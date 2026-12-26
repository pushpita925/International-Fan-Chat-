import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express, { type Request, type Response, type NextFunction } from 'express';
import multer from 'multer';
import {
  and,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  ne,
  or,
  sql,
} from 'drizzle-orm';
import { z } from 'zod';
import { db } from './src/db/index.ts';
import {
  adminAuditLogs,
  commentLikes,
  communities,
  communityInvites,
  communityMembers,
  contentReports,
  conversationParticipants,
  conversations,
  follows,
  messages,
  notifications,
  parentalConsents,
  paymentTransactions,
  postBookmarks,
  postComments,
  postLikes,
  postShares,
  posts,
  stickerPacks,
  subscriptions,
  userBlocks,
  userMutes,
  userStickerPacks,
  users,
  type MediaAttachment,
} from './src/db/schema.ts';
import {
  isOwnerEmail,
  optionalAuth,
  requireAdmin,
  requireAuth,
  type AuthRequest,
  type DbUser,
} from './src/middleware/auth.ts';
import {
  formatMethodLabel,
  getMerchantDisplayName,
  getPrivateSettlementConfigured,
  getRegionalPricing,
  REGIONAL_PRICING,
  signSandboxEvent,
  syncExpiredSubscriptionsForUser,
  verifySandboxSignature,
} from './src/server/billing.ts';
import {
  attachWebSocketServer,
  broadcastToRoom,
  notifyUserRealtime,
} from './src/server/realtime.ts';
import { ensureSeedData } from './src/server/seed.ts';
import {
  getCachedTranslationsMap,
  SUPPORTED_LANGUAGES,
  translateAndCache,
} from './src/server/translation.ts';

const PORT = Number(process.env['PORT'] || 3000);
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

// Public user projection — never expose email, dateOfBirth, or parentEmail
function toPublicUser(u: DbUser) {
  return {
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    bio: u.bio,
    avatarUrl: u.avatarUrl,
    bannerUrl: u.bannerUrl,
    websiteUrl: u.websiteUrl,
    isPrivate: u.isPrivate,
    isVerified: u.isVerified,
    isPremium: u.isPremium,
    isAdmin: u.isAdmin,
    ageTier: u.ageTier,
    countryCode: u.countryCode,
    preferredLanguage: u.preferredLanguage,
    dmPermission: u.dmPermission,
    allowQuotePosts: u.allowQuotePosts,
    accountStatus: u.accountStatus,
    followerCount: u.followerCount,
    followingCount: u.followingCount,
    postCount: u.postCount,
    createdAt: u.createdAt,
  };
}

function toSelfUser(u: DbUser) {
  return {
    ...toPublicUser(u),
    email: u.email,
    currencyCode: u.currencyCode,
    autoTranslatePosts: u.autoTranslatePosts,
    autoTranslateComments: u.autoTranslateComments,
    autoTranslateChat: u.autoTranslateChat,
    hideSensitiveMedia: u.hideSensitiveMedia,
    showOnlineStatus: u.showOnlineStatus,
    pushNotifications: u.pushNotifications,
    parentEmail: u.parentEmail,
    parentConsentStatus: u.parentConsentStatus,
    spendingEnabled: u.spendingEnabled,
    monthlySpendCapInr: u.monthlySpendCapInr,
    onboardingComplete: u.onboardingComplete,
    isOwner: isOwnerEmail(u.email),
  };
}

function computeAgeTier(dobStr: string): string {
  const dob = new Date(dobStr);
  if (Number.isNaN(dob.getTime())) return 'TEEN_13_15';
  const now = new Date();
  let age = now.getFullYear() - dob.getFullYear();
  const m = now.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < dob.getDate())) age -= 1;
  if (age < 13) return 'UNDER_13';
  if (age < 16) return 'TEEN_13_15';
  if (age < 18) return 'TEEN_16_17';
  return 'ADULT';
}

function isMinorTier(ageTier: string): boolean {
  return ageTier === 'UNDER_13' || ageTier === 'TEEN_13_15' || ageTier === 'TEEN_16_17';
}

function extractHashtags(caption: string): string[] {
  const matches = caption.match(/#([\p{L}\p{N}_]{2,32})/gu) ?? [];
  return [...new Set(matches.map((m) => m.slice(1).toLowerCase()))].slice(0, 12);
}

function slugify(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return base.length >= 3 ? base : `community-${Date.now().toString(36)}`;
}

// Slow mode tracker: key = `${communityId}:${userId}` -> epoch ms
const slowModeTracker = new Map<string, number>();

async function isBlockedEitherWay(userA: number, userB: number): Promise<boolean> {
  if (userA === userB) return false;
  const rows = await db
    .select({ blockerId: userBlocks.blockerId })
    .from(userBlocks)
    .where(
      or(
        and(eq(userBlocks.blockerId, userA), eq(userBlocks.blockedId, userB)),
        and(eq(userBlocks.blockerId, userB), eq(userBlocks.blockedId, userA))
      )
    )
    .limit(1);
  return rows.length > 0;
}

async function getBlockedAndMutedIds(userId: number): Promise<{ blocked: Set<number>; muted: Set<number> }> {
  const [blocks, mutes] = await Promise.all([
    db
      .select({ blockerId: userBlocks.blockerId, blockedId: userBlocks.blockedId })
      .from(userBlocks)
      .where(or(eq(userBlocks.blockerId, userId), eq(userBlocks.blockedId, userId))),
    db.select({ mutedId: userMutes.mutedId }).from(userMutes).where(eq(userMutes.muterId, userId)),
  ]);
  const blocked = new Set<number>();
  for (const b of blocks) {
    blocked.add(b.blockerId === userId ? b.blockedId : b.blockerId);
  }
  const muted = new Set<number>(mutes.map((m) => m.mutedId));
  return { blocked, muted };
}

async function createAndPushNotification(params: {
  recipientId: number;
  actorId: number | null;
  type: string;
  entityType?: string;
  entityId?: number;
  message: string;
}): Promise<void> {
  if (params.actorId && params.recipientId === params.actorId) return;
  const [created] = await db
    .insert(notifications)
    .values({
      recipientId: params.recipientId,
      actorId: params.actorId,
      type: params.type,
      entityType: params.entityType ?? null,
      entityId: params.entityId ?? null,
      message: params.message,
    })
    .returning();

  let actor = null;
  if (params.actorId) {
    const [a] = await db.select().from(users).where(eq(users.id, params.actorId)).limit(1);
    actor = a ? toPublicUser(a) : null;
  }
  notifyUserRealtime(params.recipientId, { ...created, actor });
}

async function hydratePosts(
  rawPosts: Array<typeof posts.$inferSelect>,
  viewer: DbUser | undefined,
  targetLang: string
) {
  if (rawPosts.length === 0) return [];

  const postIds = rawPosts.map((p) => p.id);
  const repostIds = rawPosts
    .map((p) => p.repostOfId)
    .filter((id): id is number => typeof id === 'number');
  const quotedRows =
    repostIds.length > 0
      ? await db
          .select()
          .from(posts)
          .where(and(inArray(posts.id, repostIds), isNull(posts.deletedAt)))
      : [];

  const allPostsForLookup = [...rawPosts, ...quotedRows];
  const authorIds = [...new Set(allPostsForLookup.map((p) => p.authorId))];
  const communityIds = [
    ...new Set(
      allPostsForLookup
        .map((p) => p.communityId)
        .filter((id): id is number => typeof id === 'number')
    ),
  ];

  const [authorRows, communityRows, likeRows, bookmarkRows, translations] = await Promise.all([
    authorIds.length > 0 ? db.select().from(users).where(inArray(users.id, authorIds)) : [],
    communityIds.length > 0
      ? db
          .select({
            id: communities.id,
            slug: communities.slug,
            name: communities.name,
            visibility: communities.visibility,
          })
          .from(communities)
          .where(inArray(communities.id, communityIds))
      : [],
    viewer
      ? db
          .select({ postId: postLikes.postId })
          .from(postLikes)
          .where(and(eq(postLikes.userId, viewer.id), inArray(postLikes.postId, postIds)))
      : [],
    viewer
      ? db
          .select({ postId: postBookmarks.postId })
          .from(postBookmarks)
          .where(and(eq(postBookmarks.userId, viewer.id), inArray(postBookmarks.postId, postIds)))
      : [],
    getCachedTranslationsMap(
      'POST',
      allPostsForLookup.map((p) => ({
        id: p.id,
        text: p.caption,
        sourceLanguage: p.originalLanguage,
      })),
      targetLang
    ),
  ]);

  const authorMap = new Map(authorRows.map((a) => [a.id, toPublicUser(a)]));
  const communityMap = new Map(communityRows.map((c) => [c.id, c]));
  const likedSet = new Set(likeRows.map((l) => l.postId));
  const bookmarkedSet = new Set(bookmarkRows.map((b) => b.postId));
  const quotedMap = new Map(quotedRows.map((q) => [q.id, q]));

  return rawPosts.map((p) => {
    const q = p.repostOfId ? quotedMap.get(p.repostOfId) : undefined;
    const tr = translations.get(p.id);
    const qTr = q ? translations.get(q.id) : undefined;
    return {
      ...p,
      author: authorMap.get(p.authorId) ?? null,
      community: p.communityId ? communityMap.get(p.communityId) ?? null : null,
      viewerHasLiked: likedSet.has(p.id),
      viewerHasBookmarked: bookmarkedSet.has(p.id),
      translation: tr ?? null,
      quotedPost: q
        ? {
            id: q.id,
            postType: q.postType,
            caption: q.caption,
            originalLanguage: q.originalLanguage,
            mediaJson: q.mediaJson,
            createdAt: q.createdAt,
            author: authorMap.get(q.authorId) ?? null,
            translation: qTr ?? null,
          }
        : null,
    };
  });
}

async function userOwnsSticker(user: DbUser, stickerCode: string): Promise<boolean> {
  const packs = await db.select().from(stickerPacks);
  const targetPack = packs.find((p) =>
    (p.stickersJson ?? []).some((s) => s.code === stickerCode)
  );
  if (!targetPack) return false;
  if (targetPack.accessType === 'FREE' || user.isPremium) return true;
  const unlocked = await db
    .select({ packId: userStickerPacks.packId })
    .from(userStickerPacks)
    .where(and(eq(userStickerPacks.userId, user.id), eq(userStickerPacks.packId, targetPack.id)))
    .limit(1);
  return unlocked.length > 0;
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));

// Safe static serving for user uploads (allowlist only, nosniff)
app.use('/uploads', (_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; media-src 'self'");
  next();
});
app.use('/uploads', express.static(UPLOADS_DIR, { maxAge: '7d', index: false }));

// Lazily ensure showcase seed data exists on API requests
app.use('/api', async (_req, _res, next) => {
  try {
    await ensureSeedData();
  } catch (err) {
    console.error('Lazy seed error:', err);
  }
  next();
});

// Strict Multer upload configuration (no SVG/HTML XSS)
const ALLOWED_MIME_MAP: Record<string, { ext: string; type: 'IMAGE' | 'VIDEO' | 'GIF' }> = {
  'image/jpeg': { ext: '.jpg', type: 'IMAGE' },
  'image/png': { ext: '.png', type: 'IMAGE' },
  'image/webp': { ext: '.webp', type: 'IMAGE' },
  'image/gif': { ext: '.gif', type: 'GIF' },
  'video/mp4': { ext: '.mp4', type: 'VIDEO' },
  'video/webm': { ext: '.webm', type: 'VIDEO' },
  'video/quicktime': { ext: '.mov', type: 'VIDEO' },
};

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const info = ALLOWED_MIME_MAP[file.mimetype];
    const ext = info?.ext ?? '.bin';
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_MAP[file.mimetype]) {
      cb(new Error('Unsupported file type. Use JPG, PNG, WEBP, GIF, MP4, WEBM, or MOV.'));
      return;
    }
    cb(null, true);
  },
});

// -----------------------------------------------------------------------------
// HEALTH & UPLOAD
// -----------------------------------------------------------------------------
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.post('/api/upload', requireAuth, (req: AuthRequest, res: Response) => {
  upload.single('file')(req, res, (err: unknown) => {
    if (err) {
      const msg = err instanceof Error ? err.message : 'Upload failed.';
      res.status(400).json({ error: msg });
      return;
    }
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'No file selected.' });
      return;
    }
    const info = ALLOWED_MIME_MAP[file.mimetype];
    if (info.type !== 'VIDEO' && file.size > 10 * 1024 * 1024) {
      fs.unlink(file.path, () => {});
      res.status(400).json({ error: 'Image size must be 10 MB or less.' });
      return;
    }
    res.json({
      url: `/uploads/${file.filename}`,
      mediaType: info.type,
      mimeType: file.mimetype,
      size: file.size,
    });
  });
});

// -----------------------------------------------------------------------------
// AUTH, ME & ONBOARDING
// -----------------------------------------------------------------------------
app.get('/api/me', requireAuth, async (req: AuthRequest, res: Response) => {
  const user = req.dbUser!;
  await syncExpiredSubscriptionsForUser(user.id);
  const [fresh] = await db.select().from(users).where(eq(users.id, user.id)).limit(1);
  const unreadRows = await db
    .select({ cnt: sql<number>`count(*)::int` })
    .from(notifications)
    .where(and(eq(notifications.recipientId, user.id), eq(notifications.isRead, false)));

  res.json({
    user: toSelfUser(fresh ?? user),
    unreadNotifications: unreadRows[0]?.cnt ?? 0,
    supportedLanguages: SUPPORTED_LANGUAGES,
  });
});

app.get('/api/auth/check-username', optionalAuth, async (req: AuthRequest, res: Response) => {
  const raw = String(req.query['username'] ?? '')
    .trim()
    .toLowerCase();
  if (!/^[a-z0-9_]{3,24}$/.test(raw)) {
    res.json({ available: false, reason: 'Use 3-24 lowercase letters, numbers, or underscores.' });
    return;
  }
  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.username, raw))
    .limit(1);
  const available = !existing[0] || (req.dbUser ? existing[0].id === req.dbUser.id : false);
  res.json({ available, reason: available ? undefined : 'Username is already taken.' });
});

app.post('/api/me/onboarding', requireAuth, async (req: AuthRequest, res: Response) => {
  const schema = z.object({
    username: z.string().regex(/^[a-z0-9_]{3,24}$/),
    displayName: z.string().min(2).max(50),
    dateOfBirth: z.string().min(8).max(12),
    countryCode: z.enum(['IN', 'US', 'GB', 'EU', 'JP']),
    preferredLanguage: z.string().min(2).max(5),
    parentEmail: z.string().email().optional().or(z.literal('')),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all fields with valid values.' });
    return;
  }
  const data = parsed.data;
  const user = req.dbUser!;

  const conflict = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.username, data.username), ne(users.id, user.id)))
    .limit(1);
  if (conflict.length > 0) {
    res.status(409).json({ error: 'That username is already taken.' });
    return;
  }

  const ageTier = computeAgeTier(data.dateOfBirth);
  const minor = isMinorTier(ageTier);
  const pricing = getRegionalPricing(data.countryCode);

  const [updated] = await db
    .update(users)
    .set({
      username: data.username,
      displayName: data.displayName.trim(),
      dateOfBirth: data.dateOfBirth,
      ageTier,
      countryCode: data.countryCode,
      currencyCode: pricing.currencyCode,
      preferredLanguage: data.preferredLanguage,
      isPrivate: minor ? true : user.isPrivate,
      dmPermission: minor ? 'MUTUALS_ONLY' : user.dmPermission,
      spendingEnabled: minor ? false : true,
      parentEmail: data.parentEmail ? data.parentEmail : user.parentEmail,
      parentConsentStatus:
        minor && user.parentConsentStatus === 'NOT_REQUIRED' ? 'REQUIRED' : user.parentConsentStatus,
      onboardingComplete: true,
      updatedAt: new Date(),
    })
    .where(eq(users.id, user.id))
    .returning();

  res.json({ user: toSelfUser(updated) });
});

app.patch('/api/me/profile', requireAuth, async (req: AuthRequest, res: Response) => {
  const schema = z.object({
    displayName: z.string().min(2).max(50).optional(),
    bio: z.string().max(280).optional(),
    avatarUrl: z.string().max(500).nullable().optional(),
    bannerUrl: z.string().max(500).nullable().optional(),
    websiteUrl: z.string().max(200).nullable().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile details.' });
    return;
  }
  const updates: Partial<typeof users.$inferInsert> = { updatedAt: new Date() };
  if (parsed.data.displayName !== undefined) updates.displayName = parsed.data.displayName.trim();
  if (parsed.data.bio !== undefined) updates.bio = parsed.data.bio.trim();
  if (parsed.data.avatarUrl !== undefined) updates.avatarUrl = parsed.data.avatarUrl;
  if (parsed.data.bannerUrl !== undefined) updates.bannerUrl = parsed.data.bannerUrl;
  if (parsed.data.websiteUrl !== undefined) updates.websiteUrl = parsed.data.websiteUrl;

  const [updated] = await db
    .update(users)
    .set(updates)
    .where(eq(users.id, req.dbUser!.id))
    .returning();
  res.json({ user: toSelfUser(updated) });
});

app.put('/api/me/settings', requireAuth, async (req: AuthRequest, res: Response) => {
  const schema = z.object({
    countryCode: z.enum(['IN', 'US', 'GB', 'EU', 'JP']).optional(),
    preferredLanguage: z.string().min(2).max(5).optional(),
    autoTranslatePosts: z.boolean().optional(),
    autoTranslateComments: z.boolean().optional(),
    autoTranslateChat: z.boolean().optional(),
    isPrivate: z.boolean().optional(),
    dmPermission: z.enum(['EVERYONE', 'MUTUALS_ONLY', 'NOBODY']).optional(),
    allowQuotePosts: z.boolean().optional(),
    hideSensitiveMedia: z.boolean().optional(),
    showOnlineStatus: z.boolean().optional(),
    pushNotifications: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid settings payload.' });
    return;
  }
  const d = parsed.data;
  const user = req.dbUser!;
  const updates: Partial<typeof users.$inferInsert> = { updatedAt: new Date() };

  if (d.countryCode !== undefined) {
    updates.countryCode = d.countryCode;
    updates.currencyCode = getRegionalPricing(d.countryCode).currencyCode;
  }
  if (d.preferredLanguage !== undefined) updates.preferredLanguage = d.preferredLanguage;
  if (d.autoTranslatePosts !== undefined) updates.autoTranslatePosts = d.autoTranslatePosts;
  if (d.autoTranslateComments !== undefined) updates.autoTranslateComments = d.autoTranslateComments;
  if (d.autoTranslateChat !== undefined) updates.autoTranslateChat = d.autoTranslateChat;
  if (d.isPrivate !== undefined) updates.isPrivate = d.isPrivate;
  if (d.dmPermission !== undefined) {
    if (isMinorTier(user.ageTier) && d.dmPermission === 'EVERYONE') {
      res.status(403).json({ error: 'Youth safety keeps messages restricted to mutuals or nobody.' });
      return;
    }
    updates.dmPermission = d.dmPermission;
  }
  if (d.allowQuotePosts !== undefined) updates.allowQuotePosts = d.allowQuotePosts;
  if (d.hideSensitiveMedia !== undefined) updates.hideSensitiveMedia = d.hideSensitiveMedia;
  if (d.showOnlineStatus !== undefined) updates.showOnlineStatus = d.showOnlineStatus;
  if (d.pushNotifications !== undefined) updates.pushNotifications = d.pushNotifications;

  const [updated] = await db.update(users).set(updates).where(eq(users.id, user.id)).returning();
  res.json({ user: toSelfUser(updated) });
});

app.get('/api/me/blocked', requireAuth, async (req: AuthRequest, res: Response) => {
  const rows = await db
    .select({ user: users })
    .from(userBlocks)
    .innerJoin(users, eq(users.id, userBlocks.blockedId))
    .where(eq(userBlocks.blockerId, req.dbUser!.id));
  res.json({ blockedUsers: rows.map((r) => toPublicUser(r.user)) });
});

app.post('/api/me/deactivate', requireAuth, async (req: AuthRequest, res: Response) => {
  await db
    .update(users)
    .set({ accountStatus: 'DEACTIVATED', isPrivate: true, updatedAt: new Date() })
    .where(eq(users.id, req.dbUser!.id));
  res.json({ ok: true });
});

// -----------------------------------------------------------------------------
// FEED, STORIES & EXPLORE
// -----------------------------------------------------------------------------
app.get('/api/feed', optionalAuth, async (req: AuthRequest, res: Response) => {
  const viewer = req.dbUser;
  const mode = String(req.query['mode'] ?? 'discover');
  const tag = String(req.query['tag'] ?? '')
    .trim()
    .toLowerCase();
  const q = String(req.query['q'] ?? '').trim();
  const targetLang = String(req.query['lang'] ?? viewer?.preferredLanguage ?? 'en');
  const limit = Math.min(30, Math.max(1, Number(req.query['limit'] ?? 15)));
  const offset = Math.max(0, Number(req.query['offset'] ?? 0));

  const conditions = [isNull(posts.deletedAt)];

  if (!viewer || viewer.hideSensitiveMedia || isMinorTier(viewer.ageTier)) {
    conditions.push(eq(posts.isNsfw, false));
  }

  let followingIds: number[] = [];
  if (viewer) {
    const fRows = await db
      .select({ followingId: follows.followingId })
      .from(follows)
      .where(and(eq(follows.followerId, viewer.id), eq(follows.status, 'ACCEPTED')));
    followingIds = fRows.map((f) => f.followingId);
  }

  if (mode === 'saved' && viewer) {
    const bRows = await db
      .select({ postId: postBookmarks.postId })
      .from(postBookmarks)
      .where(eq(postBookmarks.userId, viewer.id));
    if (bRows.length === 0) {
      res.json({ posts: [], hasMore: false });
      return;
    }
    conditions.push(inArray(posts.id, bRows.map((b) => b.postId)));
  } else if (mode === 'following' && viewer) {
    const allowedAuthors = [...followingIds, viewer.id];
    conditions.push(inArray(posts.authorId, allowedAuthors));
  } else {
    conditions.push(eq(posts.visibility, 'PUBLIC'));
  }

  if (q) {
    conditions.push(ilike(posts.caption, `%${q}%`));
  }

  const rows = await db
    .select()
    .from(posts)
    .where(and(...conditions))
    .orderBy(desc(posts.isPinned), desc(posts.createdAt))
    .limit(limit + 10)
    .offset(offset);

  let filtered = rows;
  if (viewer) {
    const { blocked, muted } = await getBlockedAndMutedIds(viewer.id);
    filtered = filtered.filter((p) => !blocked.has(p.authorId) && !muted.has(p.authorId));
  }
  if (tag) {
    filtered = filtered.filter((p) => (p.hashtagsJson ?? []).includes(tag));
  }

  const hasMore = filtered.length > limit;
  const page = filtered.slice(0, limit);
  const hydrated = await hydratePosts(page, viewer, targetLang);

  res.json({ posts: hydrated, hasMore });
});

app.get('/api/stories', optionalAuth, async (req: AuthRequest, res: Response) => {
  const viewer = req.dbUser;
  const recent = await db
    .select()
    .from(posts)
    .where(and(isNull(posts.deletedAt), eq(posts.visibility, 'PUBLIC'), eq(posts.isNsfw, false)))
    .orderBy(desc(posts.createdAt))
    .limit(30);

  const blocked = viewer ? (await getBlockedAndMutedIds(viewer.id)).blocked : new Set<number>();
  const withMedia = recent.filter(
    (p) => !blocked.has(p.authorId) && Array.isArray(p.mediaJson) && p.mediaJson.length > 0
  );

  const authorIds = [...new Set(withMedia.map((p) => p.authorId))];
  const authorRows =
    authorIds.length > 0 ? await db.select().from(users).where(inArray(users.id, authorIds)) : [];
  const authorMap = new Map(authorRows.map((a) => [a.id, toPublicUser(a)]));

  const seen = new Set<number>();
  const stories: Array<{
    postId: number;
    author: ReturnType<typeof toPublicUser>;
    media: MediaAttachment;
    caption: string;
    createdAt: Date;
  }> = [];

  for (const p of withMedia) {
    if (seen.has(p.authorId)) continue;
    const author = authorMap.get(p.authorId);
    if (!author) continue;
    seen.add(p.authorId);
    stories.push({
      postId: p.id,
      author,
      media: p.mediaJson[0],
      caption: p.caption,
      createdAt: p.createdAt,
    });
    if (stories.length >= 12) break;
  }

  res.json({ stories });
});

app.get('/api/explore', optionalAuth, async (req: AuthRequest, res: Response) => {
  const q = String(req.query['q'] ?? '').trim();
  const [recentPosts, commRows, userRows] = await Promise.all([
    db
      .select({ hashtagsJson: posts.hashtagsJson })
      .from(posts)
      .where(and(isNull(posts.deletedAt), eq(posts.visibility, 'PUBLIC')))
      .orderBy(desc(posts.createdAt))
      .limit(80),
    db
      .select()
      .from(communities)
      .where(
        q
          ? and(
              eq(communities.visibility, 'PUBLIC'),
              or(ilike(communities.name, `%${q}%`), ilike(communities.description, `%${q}%`))
            )
          : eq(communities.visibility, 'PUBLIC')
      )
      .orderBy(desc(communities.memberCount))
      .limit(8),
    db
      .select()
      .from(users)
      .where(
        q
          ? and(
              eq(users.accountStatus, 'ACTIVE'),
              or(ilike(users.username, `%${q}%`), ilike(users.displayName, `%${q}%`))
            )
          : eq(users.accountStatus, 'ACTIVE')
      )
      .orderBy(desc(users.followerCount))
      .limit(8),
  ]);

  const tagCounts = new Map<string, number>();
  for (const p of recentPosts) {
    for (const t of p.hashtagsJson ?? []) {
      tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1);
    }
  }
  const trendingTags = [...tagCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([tag, count]) => ({ tag, count }));

  res.json({
    trendingTags,
    communities: commRows,
    users: userRows.map(toPublicUser),
  });
});

// -----------------------------------------------------------------------------
// POSTS, COMMENTS & ENGAGEMENT
// -----------------------------------------------------------------------------
app.post('/api/posts', requireAuth, async (req: AuthRequest, res: Response) => {
  const schema = z.object({
    caption: z.string().max(2200).default(''),
    originalLanguage: z.string().min(2).max(5).default('en'),
    visibility: z.enum(['PUBLIC', 'FOLLOWERS_ONLY', 'COMMUNITY_ONLY']).default('PUBLIC'),
    postType: z.enum(['ORIGINAL', 'REPOST', 'QUOTE']).default('ORIGINAL'),
    repostOfId: z.number().int().positive().nullable().optional(),
    communityId: z.number().int().positive().nullable().optional(),
    isNsfw: z.boolean().default(false),
    mediaJson: z
      .array(
        z.object({
          mediaType: z.enum(['IMAGE', 'VIDEO', 'GIF']),
          url: z.string().min(1).max(500),
          altText: z.string().max(300).optional(),
          durationSeconds: z.number().nonnegative().optional(),
        })
      )
      .max(6)
      .default([]),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid post content.' });
    return;
  }

  const user = req.dbUser!;
  const d = parsed.data;

  if (d.postType === 'ORIGINAL' && !d.caption.trim() && d.mediaJson.length === 0) {
    res.status(400).json({ error: 'Write a caption or attach a photo/video.' });
    return;
  }

  // Enforce Free (60s) vs Premium (300s) video duration limit
  const maxVideoSeconds = user.isPremium ? 300 : 60;
  for (const m of d.mediaJson) {
    if (m.mediaType === 'VIDEO' && (m.durationSeconds ?? 0) > maxVideoSeconds) {
      res.status(400).json({
        error: `Videos on your plan can be up to ${maxVideoSeconds} seconds long.`,
      });
      return;
    }
  }

  if (d.communityId) {
    const [comm] = await db
      .select()
      .from(communities)
      .where(eq(communities.id, d.communityId))
      .limit(1);
    if (!comm || comm.isFrozen) {
      res.status(400).json({ error: 'Community is unavailable or frozen.' });
      return;
    }
    const [membership] = await db
      .select()
      .from(communityMembers)
      .where(
        and(eq(communityMembers.communityId, comm.id), eq(communityMembers.userId, user.id))
      )
      .limit(1);
    if (!membership || !membership.isApproved || membership.bannedAt) {
      res.status(403).json({ error: 'Join this community before posting in it.' });
      return;
    }
  }

  if (d.repostOfId) {
    const [target] = await db
      .select()
      .from(posts)
      .where(and(eq(posts.id, d.repostOfId), isNull(posts.deletedAt)))
      .limit(1);
    if (!target) {
      res.status(404).json({ error: 'Original post not found.' });
      return;
    }
    if (d.postType === 'QUOTE') {
      const [author] = await db
        .select({ allowQuotePosts: users.allowQuotePosts })
        .from(users)
        .where(eq(users.id, target.authorId))
        .limit(1);
      if (author && !author.allowQuotePosts) {
        res.status(403).json({ error: 'The author has disabled quote posts.' });
        return;
      }
      await db
        .update(posts)
        .set({ quoteCount: sql`${posts.quoteCount} + 1` })
        .where(eq(posts.id, target.id));
    } else if (d.postType === 'REPOST') {
      await db
        .update(posts)
        .set({ repostCount: sql`${posts.repostCount} + 1` })
        .where(eq(posts.id, target.id));
    }
    await createAndPushNotification({
      recipientId: target.authorId,
      actorId: user.id,
      type: d.postType === 'QUOTE' ? 'QUOTE' : 'REPOST',
      entityType: 'POST',
      entityId: target.id,
      message: `${user.displayName} ${d.postType === 'QUOTE' ? 'quoted' : 'reposted'} your post.`,
    });
  }

  const [created] = await db
    .insert(posts)
    .values({
      authorId: user.id,
      communityId: d.communityId ?? null,
      postType: d.postType,
      visibility: d.visibility,
      repostOfId: d.repostOfId ?? null,
      caption: d.caption.trim(),
      originalLanguage: d.originalLanguage,
      mediaJson: d.mediaJson,
      hashtagsJson: extractHashtags(d.caption),
      isNsfw: d.isNsfw,
    })
    .returning();

  await db
    .update(users)
    .set({ postCount: sql`${users.postCount} + 1` })
    .where(eq(users.id, user.id));

  const [hydrated] = await hydratePosts([created], user, user.preferredLanguage);
  res.status(201).json({ post: hydrated });
});

app.get('/api/posts/:id', optionalAuth, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid post ID.' });
    return;
  }
  const [post] = await db
    .select()
    .from(posts)
    .where(and(eq(posts.id, id), isNull(posts.deletedAt)))
    .limit(1);
  if (!post) {
    res.status(404).json({ error: 'Post not found.' });
    return;
  }
  const viewer = req.dbUser;
  const targetLang = String(req.query['lang'] ?? viewer?.preferredLanguage ?? 'en');
  const [hydrated] = await hydratePosts([post], viewer, targetLang);
  res.json({ post: hydrated });
});

app.delete('/api/posts/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  const user = req.dbUser!;
  const [post] = await db.select().from(posts).where(eq(posts.id, id)).limit(1);
  if (!post || post.deletedAt) {
    res.status(404).json({ error: 'Post not found.' });
    return;
  }
  if (post.authorId !== user.id && !user.isAdmin) {
    res.status(403).json({ error: 'You cannot delete this post.' });
    return;
  }
  await db.update(posts).set({ deletedAt: new Date() }).where(eq(posts.id, id));
  await db
    .update(users)
    .set({ postCount: sql`GREATEST(0, ${users.postCount} - 1)` })
    .where(eq(users.id, post.authorId));
  res.json({ ok: true });
});

app.post('/api/posts/:id/like', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  const user = req.dbUser!;
  const [post] = await db
    .select()
    .from(posts)
    .where(and(eq(posts.id, id), isNull(posts.deletedAt)))
    .limit(1);
  if (!post) {
    res.status(404).json({ error: 'Post not found.' });
    return;
  }
  const existing = await db
    .select()
    .from(postLikes)
    .where(and(eq(postLikes.postId, id), eq(postLikes.userId, user.id)))
    .limit(1);

  if (existing.length > 0) {
    await db
      .delete(postLikes)
      .where(and(eq(postLikes.postId, id), eq(postLikes.userId, user.id)));
    const [updated] = await db
      .update(posts)
      .set({ likeCount: sql`GREATEST(0, ${posts.likeCount} - 1)` })
      .where(eq(posts.id, id))
      .returning({ likeCount: posts.likeCount });
    res.json({ liked: false, likeCount: updated?.likeCount ?? 0 });
  } else {
    await db.insert(postLikes).values({ postId: id, userId: user.id }).onConflictDoNothing();
    const [updated] = await db
      .update(posts)
      .set({ likeCount: sql`${posts.likeCount} + 1` })
      .where(eq(posts.id, id))
      .returning({ likeCount: posts.likeCount });
    await createAndPushNotification({
      recipientId: post.authorId,
      actorId: user.id,
      type: 'LIKE',
      entityType: 'POST',
      entityId: post.id,
      message: `${user.displayName} liked your post.`,
    });
    res.json({ liked: true, likeCount: updated?.likeCount ?? 1 });
  }
});

app.post('/api/posts/:id/bookmark', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  const user = req.dbUser!;
  const existing = await db
    .select()
    .from(postBookmarks)
    .where(and(eq(postBookmarks.userId, user.id), eq(postBookmarks.postId, id)))
    .limit(1);
  if (existing.length > 0) {
    await db
      .delete(postBookmarks)
      .where(and(eq(postBookmarks.userId, user.id), eq(postBookmarks.postId, id)));
    res.json({ bookmarked: false });
  } else {
    await db.insert(postBookmarks).values({ userId: user.id, postId: id }).onConflictDoNothing();
    res.json({ bookmarked: true });
  }
});

app.post('/api/posts/:id/share', optionalAuth, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  const channel = String(req.body?.channel ?? 'COPY_LINK').slice(0, 40);
  await db.insert(postShares).values({
    postId: id,
    userId: req.dbUser?.id ?? null,
    channel,
  });
  const [updated] = await db
    .update(posts)
    .set({ shareCount: sql`${posts.shareCount} + 1` })
    .where(eq(posts.id, id))
    .returning({ shareCount: posts.shareCount });
  res.json({ shareCount: updated?.shareCount ?? 0 });
});

app.get('/api/posts/:id/comments', optionalAuth, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  const viewer = req.dbUser;
  const targetLang = String(req.query['lang'] ?? viewer?.preferredLanguage ?? 'en');

  const rows = await db
    .select()
    .from(postComments)
    .where(and(eq(postComments.postId, id), isNull(postComments.deletedAt)))
    .orderBy(postComments.createdAt);

  if (rows.length === 0) {
    res.json({ comments: [] });
    return;
  }

  const authorIds = [...new Set(rows.map((r) => r.authorId))];
  const commentIds = rows.map((r) => r.id);

  const [authorRows, likeRows, translations] = await Promise.all([
    db.select().from(users).where(inArray(users.id, authorIds)),
    viewer
      ? db
          .select({ commentId: commentLikes.commentId })
          .from(commentLikes)
          .where(and(eq(commentLikes.userId, viewer.id), inArray(commentLikes.commentId, commentIds)))
      : [],
    getCachedTranslationsMap(
      'COMMENT',
      rows.map((r) => ({ id: r.id, text: r.content, sourceLanguage: r.originalLanguage })),
      targetLang
    ),
  ]);

  const authorMap = new Map(authorRows.map((a) => [a.id, toPublicUser(a)]));
  const likedSet = new Set(likeRows.map((l) => l.commentId));

  res.json({
    comments: rows.map((c) => ({
      ...c,
      author: authorMap.get(c.authorId) ?? null,
      viewerHasLiked: likedSet.has(c.id),
      translation: translations.get(c.id) ?? null,
    })),
  });
});

app.post('/api/posts/:id/comments', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  const user = req.dbUser!;
  const schema = z.object({
    content: z.string().min(1).max(1000),
    parentCommentId: z.number().int().positive().nullable().optional(),
    originalLanguage: z.string().min(2).max(5).default('en'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Comment cannot be empty.' });
    return;
  }
  const [post] = await db
    .select()
    .from(posts)
    .where(and(eq(posts.id, id), isNull(posts.deletedAt)))
    .limit(1);
  if (!post || post.commentsDisabled) {
    res.status(400).json({ error: 'Comments are unavailable for this post.' });
    return;
  }

  const [created] = await db
    .insert(postComments)
    .values({
      postId: id,
      authorId: user.id,
      parentCommentId: parsed.data.parentCommentId ?? null,
      content: parsed.data.content.trim(),
      originalLanguage: parsed.data.originalLanguage,
    })
    .returning();

  await db
    .update(posts)
    .set({ commentCount: sql`${posts.commentCount} + 1` })
    .where(eq(posts.id, id));

  await createAndPushNotification({
    recipientId: post.authorId,
    actorId: user.id,
    type: 'COMMENT',
    entityType: 'POST',
    entityId: post.id,
    message: `${user.displayName} commented on your post.`,
  });

  res.status(201).json({
    comment: {
      ...created,
      author: toPublicUser(user),
      viewerHasLiked: false,
      translation: null,
    },
  });
});

app.post('/api/comments/:id/like', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  const user = req.dbUser!;
  const existing = await db
    .select()
    .from(commentLikes)
    .where(and(eq(commentLikes.commentId, id), eq(commentLikes.userId, user.id)))
    .limit(1);
  if (existing.length > 0) {
    await db
      .delete(commentLikes)
      .where(and(eq(commentLikes.commentId, id), eq(commentLikes.userId, user.id)));
    const [u] = await db
      .update(postComments)
      .set({ likeCount: sql`GREATEST(0, ${postComments.likeCount} - 1)` })
      .where(eq(postComments.id, id))
      .returning({ likeCount: postComments.likeCount });
    res.json({ liked: false, likeCount: u?.likeCount ?? 0 });
  } else {
    await db.insert(commentLikes).values({ commentId: id, userId: user.id }).onConflictDoNothing();
    const [u] = await db
      .update(postComments)
      .set({ likeCount: sql`${postComments.likeCount} + 1` })
      .where(eq(postComments.id, id))
      .returning({ likeCount: postComments.likeCount });
    res.json({ liked: true, likeCount: u?.likeCount ?? 1 });
  }
});

// -----------------------------------------------------------------------------
// TRANSLATION (Gemini Server-Side + DB Cache)
// -----------------------------------------------------------------------------
app.post('/api/translate', optionalAuth, async (req: AuthRequest, res: Response) => {
  const schema = z.object({
    targetType: z.enum(['POST', 'COMMENT', 'MESSAGE']),
    targetId: z.number().int().positive(),
    text: z.string().min(1).max(3000),
    sourceLanguage: z.string().optional(),
    targetLanguage: z.string().min(2).max(5).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid translation request.' });
    return;
  }
  const targetLang = parsed.data.targetLanguage || req.dbUser?.preferredLanguage || 'en';
  try {
    const result = await translateAndCache({
      targetType: parsed.data.targetType,
      targetId: parsed.data.targetId,
      text: parsed.data.text,
      sourceLanguage: parsed.data.sourceLanguage,
      targetLanguage: targetLang,
    });
    res.json(result);
  } catch (err) {
    console.error('Translation error:', err);
    res.status(502).json({ error: 'Could not translate right now. Please try again shortly.' });
  }
});

// -----------------------------------------------------------------------------
// PROFILES, FOLLOWS, BLOCKS, MUTES & REPORTS
// -----------------------------------------------------------------------------
app.get('/api/profiles/:username', optionalAuth, async (req: AuthRequest, res: Response) => {
  const username = String(req.params['username']).toLowerCase();
  const viewer = req.dbUser;
  const [target] = await db.select().from(users).where(eq(users.username, username)).limit(1);
  if (!target || target.accountStatus === 'DEACTIVATED') {
    res.status(404).json({ error: 'Profile not found.' });
    return;
  }

  let followStatus: string | null = null;
  let isBlocked = false;
  let isMuted = false;

  if (viewer && viewer.id !== target.id) {
    const [fRow, bRow, mRow] = await Promise.all([
      db
        .select({ status: follows.status })
        .from(follows)
        .where(and(eq(follows.followerId, viewer.id), eq(follows.followingId, target.id)))
        .limit(1),
      db
        .select()
        .from(userBlocks)
        .where(and(eq(userBlocks.blockerId, viewer.id), eq(userBlocks.blockedId, target.id)))
        .limit(1),
      db
        .select()
        .from(userMutes)
        .where(and(eq(userMutes.muterId, viewer.id), eq(userMutes.mutedId, target.id)))
        .limit(1),
    ]);
    followStatus = fRow[0]?.status ?? null;
    isBlocked = bRow.length > 0;
    isMuted = mRow.length > 0;
  }

  const canSeePosts =
    !target.isPrivate || viewer?.id === target.id || viewer?.isAdmin || followStatus === 'ACCEPTED';

  const rawPosts = canSeePosts
    ? await db
        .select()
        .from(posts)
        .where(and(eq(posts.authorId, target.id), isNull(posts.deletedAt)))
        .orderBy(desc(posts.createdAt))
        .limit(30)
    : [];

  const hydrated = await hydratePosts(rawPosts, viewer, viewer?.preferredLanguage ?? 'en');

  res.json({
    profile: toPublicUser(target),
    followStatus,
    isBlocked,
    isMuted,
    canSeePosts,
    posts: hydrated,
  });
});

app.get('/api/profiles/:username/connections', optionalAuth, async (req: AuthRequest, res: Response) => {
  const username = String(req.params['username']).toLowerCase();
  const kind = String(req.query['kind'] ?? 'followers');
  const [target] = await db.select().from(users).where(eq(users.username, username)).limit(1);
  if (!target) {
    res.status(404).json({ error: 'Profile not found.' });
    return;
  }
  const rows =
    kind === 'following'
      ? await db
          .select({ user: users })
          .from(follows)
          .innerJoin(users, eq(users.id, follows.followingId))
          .where(and(eq(follows.followerId, target.id), eq(follows.status, 'ACCEPTED')))
      : await db
          .select({ user: users })
          .from(follows)
          .innerJoin(users, eq(users.id, follows.followerId))
          .where(and(eq(follows.followingId, target.id), eq(follows.status, 'ACCEPTED')));

  res.json({ users: rows.map((r) => toPublicUser(r.user)) });
});

app.post('/api/profiles/:username/follow', requireAuth, async (req: AuthRequest, res: Response) => {
  const username = String(req.params['username']).toLowerCase();
  const viewer = req.dbUser!;
  const [target] = await db.select().from(users).where(eq(users.username, username)).limit(1);
  if (!target) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  if (target.id === viewer.id) {
    res.status(400).json({ error: 'You cannot follow yourself.' });
    return;
  }
  if (await isBlockedEitherWay(viewer.id, target.id)) {
    res.status(403).json({ error: 'Action blocked.' });
    return;
  }

  const [existing] = await db
    .select()
    .from(follows)
    .where(and(eq(follows.followerId, viewer.id), eq(follows.followingId, target.id)))
    .limit(1);

  if (existing) {
    await db
      .delete(follows)
      .where(and(eq(follows.followerId, viewer.id), eq(follows.followingId, target.id)));
    if (existing.status === 'ACCEPTED') {
      await db
        .update(users)
        .set({ followerCount: sql`GREATEST(0, ${users.followerCount} - 1)` })
        .where(eq(users.id, target.id));
      await db
        .update(users)
        .set({ followingCount: sql`GREATEST(0, ${users.followingCount} - 1)` })
        .where(eq(users.id, viewer.id));
    }
    res.json({ followStatus: null });
    return;
  }

  const status = target.isPrivate ? 'PENDING' : 'ACCEPTED';
  await db.insert(follows).values({
    followerId: viewer.id,
    followingId: target.id,
    status,
  });

  if (status === 'ACCEPTED') {
    await db
      .update(users)
      .set({ followerCount: sql`${users.followerCount} + 1` })
      .where(eq(users.id, target.id));
    await db
      .update(users)
      .set({ followingCount: sql`${users.followingCount} + 1` })
      .where(eq(users.id, viewer.id));
  }

  await createAndPushNotification({
    recipientId: target.id,
    actorId: viewer.id,
    type: status === 'PENDING' ? 'FOLLOW_REQUEST' : 'FOLLOW',
    entityType: 'USER',
    entityId: viewer.id,
    message:
      status === 'PENDING'
        ? `${viewer.displayName} requested to follow you.`
        : `${viewer.displayName} started following you.`,
  });

  res.json({ followStatus: status });
});

app.get('/api/follows/requests', requireAuth, async (req: AuthRequest, res: Response) => {
  const rows = await db
    .select({ user: users, createdAt: follows.createdAt })
    .from(follows)
    .innerJoin(users, eq(users.id, follows.followerId))
    .where(and(eq(follows.followingId, req.dbUser!.id), eq(follows.status, 'PENDING')))
    .orderBy(desc(follows.createdAt));

  res.json({
    requests: rows.map((r) => ({ user: toPublicUser(r.user), createdAt: r.createdAt })),
  });
});

app.post('/api/follows/requests', requireAuth, async (req: AuthRequest, res: Response) => {
  const schema = z.object({
    followerId: z.number().int().positive(),
    action: z.enum(['ACCEPT', 'REJECT']),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid follow request action.' });
    return;
  }
  const viewer = req.dbUser!;
  const [reqRow] = await db
    .select()
    .from(follows)
    .where(
      and(
        eq(follows.followerId, parsed.data.followerId),
        eq(follows.followingId, viewer.id),
        eq(follows.status, 'PENDING')
      )
    )
    .limit(1);
  if (!reqRow) {
    res.status(404).json({ error: 'Follow request not found.' });
    return;
  }

  if (parsed.data.action === 'ACCEPT') {
    await db
      .update(follows)
      .set({ status: 'ACCEPTED' })
      .where(
        and(eq(follows.followerId, reqRow.followerId), eq(follows.followingId, viewer.id))
      );
    await db
      .update(users)
      .set({ followerCount: sql`${users.followerCount} + 1` })
      .where(eq(users.id, viewer.id));
    await db
      .update(users)
      .set({ followingCount: sql`${users.followingCount} + 1` })
      .where(eq(users.id, reqRow.followerId));
    await createAndPushNotification({
      recipientId: reqRow.followerId,
      actorId: viewer.id,
      type: 'FOLLOW_ACCEPTED',
      entityType: 'USER',
      entityId: viewer.id,
      message: `${viewer.displayName} accepted your follow request.`,
    });
  } else {
    await db
      .delete(follows)
      .where(
        and(eq(follows.followerId, reqRow.followerId), eq(follows.followingId, viewer.id))
      );
  }
  res.json({ ok: true });
});

app.post('/api/profiles/:username/block', requireAuth, async (req: AuthRequest, res: Response) => {
  const viewer = req.dbUser!;
  const [target] = await db
    .select()
    .from(users)
    .where(eq(users.username, String(req.params['username']).toLowerCase()))
    .limit(1);
  if (!target || target.id === viewer.id) {
    res.status(400).json({ error: 'Invalid user.' });
    return;
  }
  const existing = await db
    .select()
    .from(userBlocks)
    .where(and(eq(userBlocks.blockerId, viewer.id), eq(userBlocks.blockedId, target.id)))
    .limit(1);
  if (existing.length > 0) {
    await db
      .delete(userBlocks)
      .where(and(eq(userBlocks.blockerId, viewer.id), eq(userBlocks.blockedId, target.id)));
    res.json({ blocked: false });
  } else {
    await db
      .insert(userBlocks)
      .values({ blockerId: viewer.id, blockedId: target.id })
      .onConflictDoNothing();
    await db
      .delete(follows)
      .where(
        or(
          and(eq(follows.followerId, viewer.id), eq(follows.followingId, target.id)),
          and(eq(follows.followerId, target.id), eq(follows.followingId, viewer.id))
        )
      );
    res.json({ blocked: true });
  }
});

app.post('/api/profiles/:username/mute', requireAuth, async (req: AuthRequest, res: Response) => {
  const viewer = req.dbUser!;
  const [target] = await db
    .select()
    .from(users)
    .where(eq(users.username, String(req.params['username']).toLowerCase()))
    .limit(1);
  if (!target || target.id === viewer.id) {
    res.status(400).json({ error: 'Invalid user.' });
    return;
  }
  const existing = await db
    .select()
    .from(userMutes)
    .where(and(eq(userMutes.muterId, viewer.id), eq(userMutes.mutedId, target.id)))
    .limit(1);
  if (existing.length > 0) {
    await db
      .delete(userMutes)
      .where(and(eq(userMutes.muterId, viewer.id), eq(userMutes.mutedId, target.id)));
    res.json({ muted: false });
  } else {
    await db
      .insert(userMutes)
      .values({ muterId: viewer.id, mutedId: target.id })
      .onConflictDoNothing();
    res.json({ muted: true });
  }
});

app.post('/api/reports', requireAuth, async (req: AuthRequest, res: Response) => {
  const schema = z.object({
    targetType: z.enum(['POST', 'COMMENT', 'USER', 'COMMUNITY', 'MESSAGE']),
    targetId: z.number().int().positive(),
    reportedUserId: z.number().int().positive().nullable().optional(),
    reason: z.string().min(2).max(80),
    details: z.string().max(600).default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please select a reason for reporting.' });
    return;
  }
  const highRisk = /safety|minor|self-harm|abuse|scam/i.test(parsed.data.reason);
  const [report] = await db
    .insert(contentReports)
    .values({
      reporterId: req.dbUser!.id,
      reportedUserId: parsed.data.reportedUserId ?? null,
      targetType: parsed.data.targetType,
      targetId: parsed.data.targetId,
      reason: parsed.data.reason,
      details: parsed.data.details,
      riskLevel: highRisk ? 'HIGH' : 'MEDIUM',
    })
    .returning();
  res.status(201).json({ report });
});

// -----------------------------------------------------------------------------
// COMMUNITIES (Up to 50,000 Members)
// -----------------------------------------------------------------------------
app.get('/api/communities', optionalAuth, async (req: AuthRequest, res: Response) => {
  const viewer = req.dbUser;
  const rows = await db.select().from(communities).orderBy(desc(communities.memberCount));

  let memberMap = new Map<number, typeof communityMembers.$inferSelect>();
  if (viewer) {
    const mRows = await db
      .select()
      .from(communityMembers)
      .where(eq(communityMembers.userId, viewer.id));
    memberMap = new Map(mRows.map((m) => [m.communityId, m]));
  }

  res.json({
    communities: rows.map((c) => {
      const m = memberMap.get(c.id);
      return {
        ...c,
        viewerMembership: m
          ? { role: m.role, isApproved: m.isApproved, mutedUntil: m.mutedUntil, bannedAt: m.bannedAt }
          : null,
      };
    }),
  });
});

app.post('/api/communities', requireAuth, async (req: AuthRequest, res: Response) => {
  const schema = z.object({
    name: z.string().min(3).max(60),
    description: z.string().max(400).default(''),
    rules: z.string().max(800).default('Be kind, respect languages, and follow community safety guidelines.'),
    visibility: z.enum(['PUBLIC', 'PRIVATE', 'PREMIUM_ONLY']).default('PUBLIC'),
    joinApprovalRequired: z.boolean().default(false),
    slowModeSeconds: z.number().int().min(0).max(120).default(0),
    primaryLanguage: z.string().min(2).max(5).default('en'),
    bannerUrl: z.string().max(500).nullable().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a valid community name.' });
    return;
  }
  const user = req.dbUser!;
  const d = parsed.data;
  const slug = `${slugify(d.name)}-${crypto.randomBytes(2).toString('hex')}`;

  const [created] = await db
    .insert(communities)
    .values({
      slug,
      name: d.name.trim(),
      description: d.description.trim(),
      rules: d.rules.trim(),
      ownerId: user.id,
      visibility: d.visibility,
      joinApprovalRequired: d.joinApprovalRequired,
      slowModeSeconds: d.slowModeSeconds,
      primaryLanguage: d.primaryLanguage,
      bannerUrl: d.bannerUrl ?? '/src/assets/images/community_banner_global_1798266679480.jpg',
      maxMembers: 50000,
      memberCount: 1,
    })
    .returning();

  await db.insert(communityMembers).values({
    communityId: created.id,
    userId: user.id,
    role: 'OWNER',
    isApproved: true,
  });

  await db.insert(conversations).values({
    type: 'COMMUNITY_CHAT',
    communityId: created.id,
    title: `${created.name} Chat`,
    lastMessageAt: new Date(),
  });

  res.status(201).json({ community: created });
});

app.get('/api/communities/:slug', optionalAuth, async (req: AuthRequest, res: Response) => {
  const slug = String(req.params['slug']);
  const viewer = req.dbUser;
  const [comm] = await db.select().from(communities).where(eq(communities.slug, slug)).limit(1);
  if (!comm) {
    res.status(404).json({ error: 'Community not found.' });
    return;
  }

  const [memberRows, rawPosts, inviteRows, chatConv] = await Promise.all([
    db
      .select({ member: communityMembers, user: users })
      .from(communityMembers)
      .innerJoin(users, eq(users.id, communityMembers.userId))
      .where(eq(communityMembers.communityId, comm.id))
      .orderBy(desc(communityMembers.joinedAt))
      .limit(100),
    db
      .select()
      .from(posts)
      .where(and(eq(posts.communityId, comm.id), isNull(posts.deletedAt)))
      .orderBy(desc(posts.isPinned), desc(posts.createdAt))
      .limit(30),
    db
      .select()
      .from(communityInvites)
      .where(eq(communityInvites.communityId, comm.id))
      .orderBy(desc(communityInvites.createdAt))
      .limit(10),
    db
      .select()
      .from(conversations)
      .where(and(eq(conversations.communityId, comm.id), eq(conversations.type, 'COMMUNITY_CHAT')))
      .limit(1),
  ]);

  const viewerMember = viewer ? memberRows.find((r) => r.user.id === viewer.id)?.member ?? null : null;
  const canViewContent =
    comm.visibility === 'PUBLIC' ||
    viewer?.isAdmin ||
    (viewerMember?.isApproved && !viewerMember.bannedAt);

  const hydratedPosts = canViewContent
    ? await hydratePosts(rawPosts, viewer, viewer?.preferredLanguage ?? 'en')
    : [];

  res.json({
    community: comm,
    chatConversationId: chatConv[0]?.id ?? null,
    viewerMembership: viewerMember
      ? {
          role: viewerMember.role,
          isApproved: viewerMember.isApproved,
          mutedUntil: viewerMember.mutedUntil,
          bannedAt: viewerMember.bannedAt,
        }
      : null,
    members: memberRows.map((r) => ({
      user: toPublicUser(r.user),
      role: r.member.role,
      isApproved: r.member.isApproved,
      mutedUntil: r.member.mutedUntil,
      bannedAt: r.member.bannedAt,
      joinedAt: r.member.joinedAt,
    })),
    posts: hydratedPosts,
    invites:
      viewerMember && ['OWNER', 'ADMIN', 'MODERATOR'].includes(viewerMember.role) ? inviteRows : [],
  });
});

app.post('/api/communities/:id/join', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  const inviteCode = String(req.body?.inviteCode ?? '').trim();
  const user = req.dbUser!;

  const [comm] = await db.select().from(communities).where(eq(communities.id, id)).limit(1);
  if (!comm || comm.isFrozen) {
    res.status(404).json({ error: 'Community is unavailable.' });
    return;
  }
  if (comm.memberCount >= comm.maxMembers) {
    res.status(409).json({ error: 'This community has reached its 50,000-member limit.' });
    return;
  }
  if (comm.visibility === 'PREMIUM_ONLY' && !user.isPremium) {
    res.status(403).json({ error: 'IFC Premium is required to join this community.' });
    return;
  }
  if (comm.minAgeTier === 'ADULT' && isMinorTier(user.ageTier)) {
    res.status(403).json({ error: 'This community is restricted to adult members.' });
    return;
  }

  const [existing] = await db
    .select()
    .from(communityMembers)
    .where(and(eq(communityMembers.communityId, id), eq(communityMembers.userId, user.id)))
    .limit(1);
  if (existing?.bannedAt) {
    res.status(403).json({ error: 'You have been removed from this community.' });
    return;
  }
  if (existing) {
    res.json({ membership: existing });
    return;
  }

  let validInvite = false;
  if (inviteCode) {
    const [inv] = await db
      .select()
      .from(communityInvites)
      .where(and(eq(communityInvites.communityId, id), eq(communityInvites.code, inviteCode)))
      .limit(1);
    if (inv && (!inv.expiresAt || inv.expiresAt > new Date()) && (!inv.maxUses || inv.useCount < inv.maxUses)) {
      validInvite = true;
      await db
        .update(communityInvites)
        .set({ useCount: sql`${communityInvites.useCount} + 1` })
        .where(eq(communityInvites.id, inv.id));
    }
  }

  const isApproved = validInvite || (!comm.joinApprovalRequired && comm.visibility === 'PUBLIC');
  const [membership] = await db
    .insert(communityMembers)
    .values({
      communityId: id,
      userId: user.id,
      role: 'MEMBER',
      isApproved,
    })
    .returning();

  if (isApproved) {
    await db
      .update(communities)
      .set({ memberCount: sql`${communities.memberCount} + 1` })
      .where(eq(communities.id, id));
  }

  res.json({ membership });
});

app.post('/api/communities/:id/leave', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  const user = req.dbUser!;
  const [existing] = await db
    .select()
    .from(communityMembers)
    .where(and(eq(communityMembers.communityId, id), eq(communityMembers.userId, user.id)))
    .limit(1);
  if (!existing) {
    res.json({ ok: true });
    return;
  }
  if (existing.role === 'OWNER') {
    res.status(400).json({ error: 'Community owners cannot leave without transferring ownership.' });
    return;
  }
  await db
    .delete(communityMembers)
    .where(and(eq(communityMembers.communityId, id), eq(communityMembers.userId, user.id)));
  if (existing.isApproved && !existing.bannedAt) {
    await db
      .update(communities)
      .set({ memberCount: sql`GREATEST(1, ${communities.memberCount} - 1)` })
      .where(eq(communities.id, id));
  }
  res.json({ ok: true });
});

app.post('/api/communities/:id/invites', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  const user = req.dbUser!;
  const [m] = await db
    .select()
    .from(communityMembers)
    .where(and(eq(communityMembers.communityId, id), eq(communityMembers.userId, user.id)))
    .limit(1);
  if (!m || !['OWNER', 'ADMIN', 'MODERATOR'].includes(m.role)) {
    res.status(403).json({ error: 'Moderator permissions required.' });
    return;
  }
  const code = `IFC-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const [invite] = await db
    .insert(communityInvites)
    .values({
      communityId: id,
      createdById: user.id,
      code,
      maxUses: 50,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    })
    .returning();
  res.status(201).json({ invite });
});

app.post(
  '/api/communities/:id/announcements',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const id = Number(req.params['id']);
    const user = req.dbUser!;
    const caption = String(req.body?.caption ?? '').trim();
    if (!caption) {
      res.status(400).json({ error: 'Announcement text is required.' });
      return;
    }
    const [m] = await db
      .select()
      .from(communityMembers)
      .where(and(eq(communityMembers.communityId, id), eq(communityMembers.userId, user.id)))
      .limit(1);
    if (!m || !['OWNER', 'ADMIN', 'MODERATOR'].includes(m.role)) {
      res.status(403).json({ error: 'Only admins and moderators can post announcements.' });
      return;
    }
    const [pinned] = await db
      .insert(posts)
      .values({
        authorId: user.id,
        communityId: id,
        visibility: 'PUBLIC',
        caption,
        originalLanguage: user.preferredLanguage,
        isPinned: true,
        hashtagsJson: extractHashtags(caption),
      })
      .returning();

    const [chat] = await db
      .select()
      .from(conversations)
      .where(and(eq(conversations.communityId, id), eq(conversations.type, 'COMMUNITY_CHAT')))
      .limit(1);
    if (chat) {
      const [sysMsg] = await db
        .insert(messages)
        .values({
          conversationId: chat.id,
          senderId: user.id,
          messageType: 'SYSTEM',
          body: `Announcement: ${caption}`,
          originalLanguage: user.preferredLanguage,
        })
        .returning();
      broadcastToRoom(`community:${id}`, 'message:new', {
        ...sysMsg,
        sender: toPublicUser(user),
      });
    }

    res.status(201).json({ post: pinned });
  }
);

app.get('/api/communities/:id/chat', optionalAuth, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  const [chat] = await db
    .select()
    .from(conversations)
    .where(and(eq(conversations.communityId, id), eq(conversations.type, 'COMMUNITY_CHAT')))
    .limit(1);
  if (!chat) {
    res.json({ conversationId: null, messages: [] });
    return;
  }
  const rows = await db
    .select()
    .from(messages)
    .where(and(eq(messages.conversationId, chat.id), isNull(messages.deletedAt)))
    .orderBy(desc(messages.createdAt))
    .limit(80);
  const ordered = rows.reverse();
  const senderIds = [...new Set(ordered.map((r) => r.senderId))];
  const senderRows =
    senderIds.length > 0 ? await db.select().from(users).where(inArray(users.id, senderIds)) : [];
  const senderMap = new Map(senderRows.map((u) => [u.id, toPublicUser(u)]));
  const translations = await getCachedTranslationsMap(
    'MESSAGE',
    ordered.filter((m) => m.body).map((m) => ({ id: m.id, text: m.body, sourceLanguage: m.originalLanguage })),
    req.dbUser?.preferredLanguage ?? 'en'
  );

  res.json({
    conversationId: chat.id,
    messages: ordered.map((m) => ({
      ...m,
      sender: senderMap.get(m.senderId) ?? null,
      translation: translations.get(m.id) ?? null,
    })),
  });
});

app.post('/api/communities/:id/chat', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  const user = req.dbUser!;
  const [comm] = await db.select().from(communities).where(eq(communities.id, id)).limit(1);
  if (!comm || comm.isFrozen) {
    res.status(400).json({ error: 'Community chat is unavailable.' });
    return;
  }
  const [member] = await db
    .select()
    .from(communityMembers)
    .where(and(eq(communityMembers.communityId, id), eq(communityMembers.userId, user.id)))
    .limit(1);
  if (!member || !member.isApproved || member.bannedAt) {
    res.status(403).json({ error: 'Join this community to send messages.' });
    return;
  }
  if (member.mutedUntil && member.mutedUntil > new Date()) {
    res.status(403).json({ error: 'You are currently muted in this community.' });
    return;
  }

  // Slow mode check for non-staff
  if (comm.slowModeSeconds > 0 && !['OWNER', 'ADMIN', 'MODERATOR'].includes(member.role)) {
    const key = `${id}:${user.id}`;
    const lastSent = slowModeTracker.get(key) ?? 0;
    const waitMs = comm.slowModeSeconds * 1000 - (Date.now() - lastSent);
    if (waitMs > 0) {
      res.status(429).json({
        error: `Slow mode is active. Please wait ${Math.ceil(waitMs / 1000)}s.`,
      });
      return;
    }
    slowModeTracker.set(key, Date.now());
  }

  const schema = z.object({
    body: z.string().max(1500).default(''),
    stickerCode: z.string().max(60).nullable().optional(),
    attachmentUrl: z.string().max(500).nullable().optional(),
    attachmentType: z.enum(['IMAGE', 'VIDEO', 'GIF']).nullable().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid message.' });
    return;
  }
  const d = parsed.data;
  if (!d.body.trim() && !d.stickerCode && !d.attachmentUrl) {
    res.status(400).json({ error: 'Message cannot be empty.' });
    return;
  }
  if (d.stickerCode && !(await userOwnsSticker(user, d.stickerCode))) {
    res.status(403).json({ error: 'Unlock this sticker pack or upgrade to Premium to use it.' });
    return;
  }

  const [chat] = await db
    .select()
    .from(conversations)
    .where(and(eq(conversations.communityId, id), eq(conversations.type, 'COMMUNITY_CHAT')))
    .limit(1);
  if (!chat) {
    res.status(404).json({ error: 'Community chat not found.' });
    return;
  }

  const [created] = await db
    .insert(messages)
    .values({
      conversationId: chat.id,
      senderId: user.id,
      messageType: d.stickerCode ? 'STICKER' : d.attachmentUrl ? 'MEDIA' : 'TEXT',
      body: d.body.trim(),
      originalLanguage: user.preferredLanguage,
      stickerCode: d.stickerCode ?? null,
      attachmentUrl: d.attachmentUrl ?? null,
      attachmentType: d.attachmentType ?? null,
    })
    .returning();

  await db
    .update(conversations)
    .set({ lastMessageAt: new Date() })
    .where(eq(conversations.id, chat.id));

  const payload = { ...created, sender: toPublicUser(user), translation: null };
  broadcastToRoom(`community:${id}`, 'message:new', payload);
  res.status(201).json({ message: payload });
});

app.post(
  '/api/communities/:id/members/:userId/moderate',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const id = Number(req.params['id']);
    const targetUserId = Number(req.params['userId']);
    const actor = req.dbUser!;
    const schema = z.object({
      action: z.enum(['APPROVE', 'REJECT', 'PROMOTE', 'MUTE', 'BAN', 'UNBAN']),
      role: z.enum(['MEMBER', 'VIP', 'MODERATOR', 'ADMIN']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid moderation action.' });
      return;
    }

    const [actorMem] = await db
      .select()
      .from(communityMembers)
      .where(and(eq(communityMembers.communityId, id), eq(communityMembers.userId, actor.id)))
      .limit(1);
    if (!actor.isAdmin && (!actorMem || !['OWNER', 'ADMIN', 'MODERATOR'].includes(actorMem.role))) {
      res.status(403).json({ error: 'Moderator permissions required.' });
      return;
    }

    const [targetMem] = await db
      .select()
      .from(communityMembers)
      .where(and(eq(communityMembers.communityId, id), eq(communityMembers.userId, targetUserId)))
      .limit(1);
    if (!targetMem || targetMem.role === 'OWNER') {
      res.status(400).json({ error: 'Cannot modify this member.' });
      return;
    }

    const { action, role } = parsed.data;
    if (action === 'APPROVE') {
      await db
        .update(communityMembers)
        .set({ isApproved: true })
        .where(and(eq(communityMembers.communityId, id), eq(communityMembers.userId, targetUserId)));
      await db
        .update(communities)
        .set({ memberCount: sql`${communities.memberCount} + 1` })
        .where(eq(communities.id, id));
    } else if (action === 'REJECT') {
      await db
        .delete(communityMembers)
        .where(and(eq(communityMembers.communityId, id), eq(communityMembers.userId, targetUserId)));
    } else if (action === 'PROMOTE' && role) {
      await db
        .update(communityMembers)
        .set({ role })
        .where(and(eq(communityMembers.communityId, id), eq(communityMembers.userId, targetUserId)));
    } else if (action === 'MUTE') {
      await db
        .update(communityMembers)
        .set({ mutedUntil: new Date(Date.now() + 60 * 60 * 1000) })
        .where(and(eq(communityMembers.communityId, id), eq(communityMembers.userId, targetUserId)));
    } else if (action === 'BAN') {
      await db
        .update(communityMembers)
        .set({ bannedAt: new Date(), isApproved: false })
        .where(and(eq(communityMembers.communityId, id), eq(communityMembers.userId, targetUserId)));
      await db
        .update(communities)
        .set({ memberCount: sql`GREATEST(1, ${communities.memberCount} - 1)` })
        .where(eq(communities.id, id));
    } else if (action === 'UNBAN') {
      await db
        .update(communityMembers)
        .set({ bannedAt: null, isApproved: true })
        .where(and(eq(communityMembers.communityId, id), eq(communityMembers.userId, targetUserId)));
    }

    res.json({ ok: true });
  }
);

// -----------------------------------------------------------------------------
// PRIVATE MESSAGING & GROUP CHATS
// -----------------------------------------------------------------------------
app.get('/api/conversations', requireAuth, async (req: AuthRequest, res: Response) => {
  const viewer = req.dbUser!;
  const myPartRows = await db
    .select({ conversationId: conversationParticipants.conversationId })
    .from(conversationParticipants)
    .where(eq(conversationParticipants.userId, viewer.id));
  if (myPartRows.length === 0) {
    res.json({ conversations: [] });
    return;
  }
  const convIds = myPartRows.map((p) => p.conversationId);
  const convRows = await db
    .select()
    .from(conversations)
    .where(and(inArray(conversations.id, convIds), ne(conversations.type, 'COMMUNITY_CHAT')))
    .orderBy(desc(conversations.lastMessageAt), desc(conversations.createdAt));

  const allParts = await db
    .select({ convId: conversationParticipants.conversationId, user: users })
    .from(conversationParticipants)
    .innerJoin(users, eq(users.id, conversationParticipants.userId))
    .where(inArray(conversationParticipants.conversationId, convIds));

  const partsMap = new Map<number, ReturnType<typeof toPublicUser>[]>();
  for (const r of allParts) {
    const arr = partsMap.get(r.convId) ?? [];
    arr.push(toPublicUser(r.user));
    partsMap.set(r.convId, arr);
  }

  const lastMsgs = await Promise.all(
    convRows.map(async (c) => {
      const [m] = await db
        .select()
        .from(messages)
        .where(and(eq(messages.conversationId, c.id), isNull(messages.deletedAt)))
        .orderBy(desc(messages.createdAt))
        .limit(1);
      return { convId: c.id, msg: m ?? null };
    })
  );
  const lastMsgMap = new Map(lastMsgs.map((x) => [x.convId, x.msg]));

  res.json({
    conversations: convRows.map((c) => ({
      ...c,
      participants: partsMap.get(c.id) ?? [],
      lastMessage: lastMsgMap.get(c.id) ?? null,
    })),
  });
});

app.post('/api/conversations', requireAuth, async (req: AuthRequest, res: Response) => {
  const viewer = req.dbUser!;
  const schema = z.object({
    type: z.enum(['DIRECT', 'GROUP']).default('DIRECT'),
    targetUsername: z.string().optional(),
    memberUsernames: z.array(z.string()).max(20).optional(),
    title: z.string().max(60).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid conversation request.' });
    return;
  }

  if (parsed.data.type === 'DIRECT') {
    const uname = String(parsed.data.targetUsername ?? '')
      .trim()
      .toLowerCase();
    const [target] = await db.select().from(users).where(eq(users.username, uname)).limit(1);
    if (!target || target.id === viewer.id) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    if (await isBlockedEitherWay(viewer.id, target.id)) {
      res.status(403).json({ error: 'Messaging is blocked between these accounts.' });
      return;
    }
    if (target.dmPermission === 'NOBODY') {
      res.status(403).json({ error: 'This user has disabled direct messages.' });
      return;
    }
    // Youth safety: minors can only DM mutual followers or other approved connections
    const requiresMutual =
      target.dmPermission === 'MUTUALS_ONLY' ||
      isMinorTier(target.ageTier) ||
      isMinorTier(viewer.ageTier);
    if (requiresMutual && !viewer.isAdmin && !target.isAdmin) {
      const mutual = await db
        .select()
        .from(follows)
        .where(
          and(
            eq(follows.status, 'ACCEPTED'),
            or(
              and(eq(follows.followerId, viewer.id), eq(follows.followingId, target.id)),
              and(eq(follows.followerId, target.id), eq(follows.followingId, viewer.id))
            )
          )
        );
      if (mutual.length < 2) {
        res.status(403).json({
          error: 'Safety settings require mutual follows before starting a direct message.',
        });
        return;
      }
    }

    const directKey = [viewer.id, target.id].sort((a, b) => a - b).join(':');
    const [existing] = await db
      .select()
      .from(conversations)
      .where(eq(conversations.directKey, directKey))
      .limit(1);
    if (existing) {
      res.json({ conversation: existing });
      return;
    }

    const [created] = await db
      .insert(conversations)
      .values({ type: 'DIRECT', directKey, lastMessageAt: new Date() })
      .returning();
    await db.insert(conversationParticipants).values([
      { conversationId: created.id, userId: viewer.id, role: 'MEMBER' },
      { conversationId: created.id, userId: target.id, role: 'MEMBER' },
    ]);
    res.status(201).json({ conversation: created });
    return;
  }

  // Group chat
  const usernames = (parsed.data.memberUsernames ?? []).map((u) => u.trim().toLowerCase());
  const members =
    usernames.length > 0
      ? await db.select().from(users).where(inArray(users.username, usernames))
      : [];
  const [created] = await db
    .insert(conversations)
    .values({
      type: 'GROUP',
      title: parsed.data.title?.trim() || 'Fan Group Chat',
      lastMessageAt: new Date(),
    })
    .returning();
  const participantIds = [...new Set([viewer.id, ...members.map((m) => m.id)])];
  await db.insert(conversationParticipants).values(
    participantIds.map((uid) => ({
      conversationId: created.id,
      userId: uid,
      role: uid === viewer.id ? 'OWNER' : 'MEMBER',
    }))
  );
  res.status(201).json({ conversation: created });
});

app.get(
  '/api/conversations/:id/messages',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const id = Number(req.params['id']);
    const viewer = req.dbUser!;
    const [part] = await db
      .select()
      .from(conversationParticipants)
      .where(
        and(eq(conversationParticipants.conversationId, id), eq(conversationParticipants.userId, viewer.id))
      )
      .limit(1);
    if (!part) {
      res.status(403).json({ error: 'Not a participant in this chat.' });
      return;
    }

    const rows = await db
      .select()
      .from(messages)
      .where(and(eq(messages.conversationId, id), isNull(messages.deletedAt)))
      .orderBy(desc(messages.createdAt))
      .limit(100);
    const ordered = rows.reverse();
    const senderIds = [...new Set(ordered.map((r) => r.senderId))];
    const senderRows =
      senderIds.length > 0 ? await db.select().from(users).where(inArray(users.id, senderIds)) : [];
    const senderMap = new Map(senderRows.map((u) => [u.id, toPublicUser(u)]));
    const translations = await getCachedTranslationsMap(
      'MESSAGE',
      ordered.filter((m) => m.body).map((m) => ({ id: m.id, text: m.body, sourceLanguage: m.originalLanguage })),
      viewer.preferredLanguage
    );

    res.json({
      messages: ordered.map((m) => ({
        ...m,
        sender: senderMap.get(m.senderId) ?? null,
        translation: translations.get(m.id) ?? null,
      })),
    });
  }
);

app.post(
  '/api/conversations/:id/messages',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const id = Number(req.params['id']);
    const viewer = req.dbUser!;
    const parts = await db
      .select()
      .from(conversationParticipants)
      .where(eq(conversationParticipants.conversationId, id));
    if (!parts.some((p) => p.userId === viewer.id)) {
      res.status(403).json({ error: 'Not a participant in this chat.' });
      return;
    }

    const [conv] = await db.select().from(conversations).where(eq(conversations.id, id)).limit(1);
    if (conv?.type === 'DIRECT') {
      const other = parts.find((p) => p.userId !== viewer.id);
      if (other && (await isBlockedEitherWay(viewer.id, other.userId))) {
        res.status(403).json({ error: 'Messaging is blocked between these accounts.' });
        return;
      }
    }

    const schema = z.object({
      body: z.string().max(1500).default(''),
      stickerCode: z.string().max(60).nullable().optional(),
      attachmentUrl: z.string().max(500).nullable().optional(),
      attachmentType: z.enum(['IMAGE', 'VIDEO', 'GIF']).nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid message.' });
      return;
    }
    const d = parsed.data;
    if (!d.body.trim() && !d.stickerCode && !d.attachmentUrl) {
      res.status(400).json({ error: 'Message cannot be empty.' });
      return;
    }
    if (d.stickerCode && !(await userOwnsSticker(viewer, d.stickerCode))) {
      res.status(403).json({ error: 'Unlock this sticker pack or upgrade to Premium to use it.' });
      return;
    }

    const [created] = await db
      .insert(messages)
      .values({
        conversationId: id,
        senderId: viewer.id,
        messageType: d.stickerCode ? 'STICKER' : d.attachmentUrl ? 'MEDIA' : 'TEXT',
        body: d.body.trim(),
        originalLanguage: viewer.preferredLanguage,
        stickerCode: d.stickerCode ?? null,
        attachmentUrl: d.attachmentUrl ?? null,
        attachmentType: d.attachmentType ?? null,
      })
      .returning();

    await db
      .update(conversations)
      .set({ lastMessageAt: new Date() })
      .where(eq(conversations.id, id));

    const payload = { ...created, sender: toPublicUser(viewer), translation: null };
    broadcastToRoom(`conv:${id}`, 'message:new', payload);

    for (const p of parts) {
      if (p.userId !== viewer.id) {
        await createAndPushNotification({
          recipientId: p.userId,
          actorId: viewer.id,
          type: 'MESSAGE',
          entityType: 'CONVERSATION',
          entityId: id,
          message: `${viewer.displayName} sent you a message.`,
        });
      }
    }

    res.status(201).json({ message: payload });
  }
);

// -----------------------------------------------------------------------------
// STICKERS
// -----------------------------------------------------------------------------
app.get('/api/stickers', optionalAuth, async (req: AuthRequest, res: Response) => {
  const viewer = req.dbUser;
  const packs = await db.select().from(stickerPacks).orderBy(stickerPacks.sortOrder);
  let unlockedSet = new Set<number>();
  if (viewer) {
    const uRows = await db
      .select({ packId: userStickerPacks.packId })
      .from(userStickerPacks)
      .where(eq(userStickerPacks.userId, viewer.id));
    unlockedSet = new Set(uRows.map((u) => u.packId));
  }
  res.json({
    packs: packs.map((p) => ({
      ...p,
      isUnlocked:
        p.accessType === 'FREE' || Boolean(viewer?.isPremium) || unlockedSet.has(p.id),
    })),
  });
});

app.post('/api/stickers/unlock', requireAuth, async (req: AuthRequest, res: Response) => {
  const packId = Number(req.body?.packId);
  const viewer = req.dbUser!;
  const [pack] = await db.select().from(stickerPacks).where(eq(stickerPacks.id, packId)).limit(1);
  if (!pack) {
    res.status(404).json({ error: 'Sticker pack not found.' });
    return;
  }
  if (pack.accessType === 'PREMIUM_ONLY' && !viewer.isPremium) {
    res.status(403).json({ error: 'IFC Premium is required to unlock animated sticker packs.' });
    return;
  }
  await db
    .insert(userStickerPacks)
    .values({ userId: viewer.id, packId: pack.id })
    .onConflictDoNothing();
  res.json({ unlocked: true });
});

// -----------------------------------------------------------------------------
// NOTIFICATIONS
// -----------------------------------------------------------------------------
app.get('/api/notifications', requireAuth, async (req: AuthRequest, res: Response) => {
  const rows = await db
    .select()
    .from(notifications)
    .where(eq(notifications.recipientId, req.dbUser!.id))
    .orderBy(desc(notifications.createdAt))
    .limit(50);
  const actorIds = [...new Set(rows.map((r) => r.actorId).filter((id): id is number => id !== null))];
  const actors =
    actorIds.length > 0 ? await db.select().from(users).where(inArray(users.id, actorIds)) : [];
  const actorMap = new Map(actors.map((a) => [a.id, toPublicUser(a)]));

  res.json({
    notifications: rows.map((n) => ({
      ...n,
      actor: n.actorId ? actorMap.get(n.actorId) ?? null : null,
    })),
  });
});

app.patch('/api/notifications/read', requireAuth, async (req: AuthRequest, res: Response) => {
  await db
    .update(notifications)
    .set({ isRead: true })
    .where(eq(notifications.recipientId, req.dbUser!.id));
  res.json({ ok: true });
});

// -----------------------------------------------------------------------------
// BILLING & PREMIUM (STRICTLY SANDBOX / TEST MODE)
// -----------------------------------------------------------------------------
app.get('/api/billing/plans', requireAuth, async (req: AuthRequest, res: Response) => {
  const user = req.dbUser!;
  await syncExpiredSubscriptionsForUser(user.id);
  const [freshUser] = await db.select().from(users).where(eq(users.id, user.id)).limit(1);
  const [activeSubRows, txRows] = await Promise.all([
    db
      .select()
      .from(subscriptions)
      .where(and(eq(subscriptions.userId, user.id), eq(subscriptions.status, 'ACTIVE')))
      .orderBy(desc(subscriptions.createdAt))
      .limit(1),
    db
      .select()
      .from(paymentTransactions)
      .where(eq(paymentTransactions.userId, user.id))
      .orderBy(desc(paymentTransactions.createdAt))
      .limit(20),
  ]);

  const isOwner = isOwnerEmail((freshUser ?? user).email);
  res.json({
    isTestMode: true,
    isOwner,
    merchantDisplayName: getMerchantDisplayName(),
    ...(isOwner ? { settlementConfigured: getPrivateSettlementConfigured() } : {}),
    user: toSelfUser(freshUser ?? user),
    pricingRegions: Object.values(REGIONAL_PRICING),
    activeSubscription: isOwner ? null : activeSubRows[0] ?? null,
    transactions: isOwner ? [] : txRows,
  });
});

app.post('/api/billing/parental-consent', requireAuth, async (req: AuthRequest, res: Response) => {
  const user = req.dbUser!;
  if (isOwnerEmail(user.email)) {
    res.status(403).json({
      error: 'Premium access is permanently free for the app owner. No payment consent is needed.',
    });
    return;
  }
  const step = String(req.body?.step ?? 'request');

  if (step === 'request') {
    const schema = z.object({ parentEmail: z.string().email() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid parent or guardian email.' });
      return;
    }
    const otp = String(Math.floor(100000 + Math.random() * 900000));
    const otpHash = crypto.createHash('sha256').update(otp).digest('hex');

    await db.insert(parentalConsents).values({
      childUserId: user.id,
      parentEmail: parsed.data.parentEmail,
      otpHash,
      status: 'PENDING',
      expiresAt: new Date(Date.now() + 15 * 60 * 1000),
    });

    await db
      .update(users)
      .set({
        parentEmail: parsed.data.parentEmail,
        parentConsentStatus: 'PENDING',
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id));

    // Only expose OTP preview because app runs strictly in sandbox/test mode
    res.json({
      sent: true,
      testModeOtpPreview: otp,
      message: 'Verification code generated for parent approval (sandbox preview).',
    });
    return;
  }

  // verify step
  const otp = String(req.body?.otp ?? '').trim();
  const otpHash = crypto.createHash('sha256').update(otp).digest('hex');
  const [consent] = await db
    .select()
    .from(parentalConsents)
    .where(and(eq(parentalConsents.childUserId, user.id), eq(parentalConsents.status, 'PENDING')))
    .orderBy(desc(parentalConsents.createdAt))
    .limit(1);

  if (!consent || consent.expiresAt < new Date() || consent.otpHash !== otpHash) {
    res.status(400).json({ error: 'Invalid or expired verification code.' });
    return;
  }

  await db
    .update(parentalConsents)
    .set({ status: 'APPROVED', verifiedAt: new Date() })
    .where(eq(parentalConsents.id, consent.id));
  await db
    .update(users)
    .set({
      parentConsentStatus: 'APPROVED',
      spendingEnabled: true,
      monthlySpendCapInr: 200,
      updatedAt: new Date(),
    })
    .where(eq(users.id, user.id));

  res.json({ approved: true });
});

app.post('/api/billing/sandbox-create', requireAuth, async (req: AuthRequest, res: Response) => {
  const user = req.dbUser!;
  if (isOwnerEmail(user.email)) {
    res.status(403).json({
      error: 'Premium access is permanently free for the app owner. No payment is needed.',
    });
    return;
  }
  if (isMinorTier(user.ageTier) && user.parentConsentStatus !== 'APPROVED') {
    res.status(403).json({
      error: 'Guardian consent approval is required before enabling purchases on minor accounts.',
    });
    return;
  }

  const schema = z.object({
    countryCode: z.enum(['IN', 'US', 'GB', 'EU', 'JP']),
    methodId: z.string().min(2).max(40),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Select a valid country and payment method.' });
    return;
  }

  const region = getRegionalPricing(parsed.data.countryCode);
  const subRef = `sub_sbx_${crypto.randomUUID().slice(0, 12)}`;
  const paymentRef = `pay_sbx_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date();
  const periodEnd = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

  const [sub] = await db
    .insert(subscriptions)
    .values({
      userId: user.id,
      planCode: 'IFC_PREMIUM_MONTHLY',
      status: 'CREATED',
      provider: 'RAZORPAY_SANDBOX',
      providerSubscriptionId: subRef,
      countryCode: region.countryCode,
      currencyCode: region.currencyCode,
      amountMinor: region.amountMinor,
      preferredMethod: parsed.data.methodId,
      isTestMode: true,
      currentPeriodStart: now,
      currentPeriodEnd: periodEnd,
    })
    .returning();

  const signature = signSandboxEvent(paymentRef, subRef);
  res.json({
    isTestMode: true,
    subscriptionId: sub.id,
    subscriptionRef: subRef,
    paymentRef,
    signature,
    amountMinor: region.amountMinor,
    currencyCode: region.currencyCode,
    displayPrice: region.displayPrice,
    methodLabel: formatMethodLabel(parsed.data.methodId),
    merchantDisplayName: getMerchantDisplayName(),
  });
});

app.post('/api/billing/sandbox-verify', requireAuth, async (req: AuthRequest, res: Response) => {
  const schema = z.object({
    subscriptionId: z.number().int().positive(),
    subscriptionRef: z.string().min(4),
    paymentRef: z.string().min(4),
    signature: z.string().min(16),
    outcome: z.enum(['SUCCEEDED', 'FAILED']),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid sandbox verification payload.' });
    return;
  }
  const d = parsed.data;
  if (!verifySandboxSignature(d.paymentRef, d.subscriptionRef, d.signature)) {
    res.status(403).json({ error: 'Invalid sandbox payment signature.' });
    return;
  }

  const user = req.dbUser!;
  if (isOwnerEmail(user.email)) {
    res.status(403).json({
      error: 'Premium access is permanently free for the app owner. No payment is needed.',
    });
    return;
  }
  const [sub] = await db
    .select()
    .from(subscriptions)
    .where(and(eq(subscriptions.id, d.subscriptionId), eq(subscriptions.userId, user.id)))
    .limit(1);
  if (!sub || sub.providerSubscriptionId !== d.subscriptionRef) {
    res.status(404).json({ error: 'Subscription session not found.' });
    return;
  }

  const methodLabel = formatMethodLabel(sub.preferredMethod);

  if (d.outcome === 'FAILED') {
    await db
      .update(subscriptions)
      .set({ status: 'FAILED', updatedAt: new Date() })
      .where(eq(subscriptions.id, sub.id));
    await db
      .insert(paymentTransactions)
      .values({
        subscriptionId: sub.id,
        userId: user.id,
        provider: 'RAZORPAY_SANDBOX',
        providerPaymentId: d.paymentRef,
        currencyCode: sub.currencyCode,
        amountMinor: sub.amountMinor,
        status: 'FAILED',
        paymentMethodLabel: methodLabel,
        failureReason: 'Simulated decline in sandbox test mode.',
        isTestMode: true,
      })
      .onConflictDoNothing();
    res.json({ success: false, status: 'FAILED' });
    return;
  }

  await db
    .update(subscriptions)
    .set({ status: 'ACTIVE', cancelAtPeriodEnd: false, updatedAt: new Date() })
    .where(eq(subscriptions.id, sub.id));
  await db
    .update(users)
    .set({
      isPremium: true,
      countryCode: sub.countryCode,
      currencyCode: sub.currencyCode,
      updatedAt: new Date(),
    })
    .where(eq(users.id, user.id));
  await db
    .insert(paymentTransactions)
    .values({
      subscriptionId: sub.id,
      userId: user.id,
      provider: 'RAZORPAY_SANDBOX',
      providerPaymentId: d.paymentRef,
      currencyCode: sub.currencyCode,
      amountMinor: sub.amountMinor,
      status: 'CAPTURED',
      paymentMethodLabel: methodLabel,
      isTestMode: true,
    })
    .onConflictDoNothing();

  await createAndPushNotification({
    recipientId: user.id,
    actorId: null,
    type: 'PREMIUM_ACTIVE',
    entityType: 'SUBSCRIPTION',
    entityId: sub.id,
    message: `IFC Premium (Test Mode) is now active via ${methodLabel}.`,
  });

  res.json({ success: true, status: 'ACTIVE' });
});

app.post('/api/billing/cancel', requireAuth, async (req: AuthRequest, res: Response) => {
  const user = req.dbUser!;
  if (isOwnerEmail(user.email)) {
    res.status(403).json({
      error: 'The app owner has permanent free access and no subscription to cancel.',
    });
    return;
  }
  await db
    .update(subscriptions)
    .set({ cancelAtPeriodEnd: true, canceledAt: new Date(), updatedAt: new Date() })
    .where(and(eq(subscriptions.userId, user.id), eq(subscriptions.status, 'ACTIVE')));
  res.json({ ok: true });
});

// -----------------------------------------------------------------------------
// ADMIN DASHBOARD & MODERATION
// -----------------------------------------------------------------------------
app.get('/api/admin/overview', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  const q = String(req.query['q'] ?? '').trim();
  const [userCount, postCount, commCount, premiumCount, reportRows, commRows, userRows, auditRows] =
    await Promise.all([
      db.select({ cnt: sql<number>`count(*)::int` }).from(users),
      db.select({ cnt: sql<number>`count(*)::int` }).from(posts).where(isNull(posts.deletedAt)),
      db.select({ cnt: sql<number>`count(*)::int` }).from(communities),
      db.select({ cnt: sql<number>`count(*)::int` }).from(users).where(eq(users.isPremium, true)),
      db.select().from(contentReports).orderBy(desc(contentReports.createdAt)).limit(40),
      db.select().from(communities).orderBy(desc(communities.memberCount)).limit(30),
      db
        .select()
        .from(users)
        .where(q ? or(ilike(users.username, `%${q}%`), ilike(users.displayName, `%${q}%`)) : undefined)
        .orderBy(desc(users.createdAt))
        .limit(25),
      db.select().from(adminAuditLogs).orderBy(desc(adminAuditLogs.createdAt)).limit(20),
    ]);

  // Hydrate report content previews so moderators see the actual reported content
  const reportedPostIds = reportRows.filter((r) => r.targetType === 'POST').map((r) => r.targetId);
  const reportedCommentIds = reportRows
    .filter((r) => r.targetType === 'COMMENT')
    .map((r) => r.targetId);
  const relatedUserIds = [
    ...new Set(
      reportRows
        .flatMap((r) => [r.reporterId, r.reportedUserId])
        .filter((x): x is number => typeof x === 'number')
    ),
  ];

  const [rPosts, rComments, rUsers] = await Promise.all([
    reportedPostIds.length > 0
      ? db.select().from(posts).where(inArray(posts.id, reportedPostIds))
      : [],
    reportedCommentIds.length > 0
      ? db.select().from(postComments).where(inArray(postComments.id, reportedCommentIds))
      : [],
    relatedUserIds.length > 0 ? db.select().from(users).where(inArray(users.id, relatedUserIds)) : [],
  ]);

  const postPreviewMap = new Map(rPosts.map((p) => [p.id, p.caption || '[Media post]']));
  const commentPreviewMap = new Map(rComments.map((c) => [c.id, c.content]));
  const userMap = new Map(rUsers.map((u) => [u.id, toPublicUser(u)]));

  res.json({
    stats: {
      totalUsers: userCount[0]?.cnt ?? 0,
      totalPosts: postCount[0]?.cnt ?? 0,
      totalCommunities: commCount[0]?.cnt ?? 0,
      premiumUsers: premiumCount[0]?.cnt ?? 0,
      openReports: reportRows.filter((r) => r.status === 'OPEN').length,
    },
    reports: reportRows.map((r) => ({
      ...r,
      reporter: userMap.get(r.reporterId) ?? null,
      reportedUser: r.reportedUserId ? userMap.get(r.reportedUserId) ?? null : null,
      previewText:
        r.targetType === 'POST'
          ? postPreviewMap.get(r.targetId) ?? 'Post removed or unavailable'
          : r.targetType === 'COMMENT'
          ? commentPreviewMap.get(r.targetId) ?? 'Comment removed or unavailable'
          : r.details || `${r.targetType} #${r.targetId}`,
    })),
    communities: commRows,
    users: userRows.map(toPublicUser),
    auditLogs: auditRows,
  });
});

app.post(
  '/api/admin/reports/:id/resolve',
  requireAuth,
  requireAdmin,
  async (req: AuthRequest, res: Response) => {
    const id = Number(req.params['id']);
    const action = String(req.body?.action ?? '');
    if (!['DISMISS', 'REMOVE_CONTENT', 'BAN_USER'].includes(action)) {
      res.status(400).json({ error: 'Invalid resolution action.' });
      return;
    }
    const [report] = await db
      .select()
      .from(contentReports)
      .where(eq(contentReports.id, id))
      .limit(1);
    if (!report) {
      res.status(404).json({ error: 'Report not found.' });
      return;
    }

    if (action === 'REMOVE_CONTENT') {
      if (report.targetType === 'POST') {
        await db.update(posts).set({ deletedAt: new Date() }).where(eq(posts.id, report.targetId));
      } else if (report.targetType === 'COMMENT') {
        await db
          .update(postComments)
          .set({ deletedAt: new Date() })
          .where(eq(postComments.id, report.targetId));
      }
    } else if (action === 'BAN_USER' && report.reportedUserId) {
      await db
        .update(users)
        .set({ accountStatus: 'BANNED', updatedAt: new Date() })
        .where(eq(users.id, report.reportedUserId));
    }

    await db
      .update(contentReports)
      .set({
        status: action === 'DISMISS' ? 'DISMISSED' : 'RESOLVED',
        resolvedById: req.dbUser!.id,
        resolvedAt: new Date(),
      })
      .where(eq(contentReports.id, id));

    await db.insert(adminAuditLogs).values({
      adminId: req.dbUser!.id,
      action: `REPORT_${action}`,
      targetType: report.targetType,
      targetId: report.targetId,
      details: `Resolved report #${id} (${report.reason})`,
    });

    res.json({ ok: true });
  }
);

app.post(
  '/api/admin/communities/:id/toggle-freeze',
  requireAuth,
  requireAdmin,
  async (req: AuthRequest, res: Response) => {
    const id = Number(req.params['id']);
    const [comm] = await db.select().from(communities).where(eq(communities.id, id)).limit(1);
    if (!comm) {
      res.status(404).json({ error: 'Community not found.' });
      return;
    }
    const nextFrozen = !comm.isFrozen;
    await db.update(communities).set({ isFrozen: nextFrozen }).where(eq(communities.id, id));
    await db.insert(adminAuditLogs).values({
      adminId: req.dbUser!.id,
      action: nextFrozen ? 'COMMUNITY_FREEZE' : 'COMMUNITY_UNFREEZE',
      targetType: 'COMMUNITY',
      targetId: id,
      details: comm.name,
    });
    res.json({ isFrozen: nextFrozen });
  }
);

app.post(
  '/api/admin/users/:id/status',
  requireAuth,
  requireAdmin,
  async (req: AuthRequest, res: Response) => {
    const id = Number(req.params['id']);
    const status = String(req.body?.status ?? '');
    if (!['ACTIVE', 'SUSPENDED', 'BANNED'].includes(status)) {
      res.status(400).json({ error: 'Invalid status.' });
      return;
    }
    await db
      .update(users)
      .set({ accountStatus: status, updatedAt: new Date() })
      .where(eq(users.id, id));
    await db.insert(adminAuditLogs).values({
      adminId: req.dbUser!.id,
      action: `USER_${status}`,
      targetType: 'USER',
      targetId: id,
      details: `Account status changed to ${status}`,
    });
    res.json({ status });
  }
);

// Error handler for API routes
app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error('API error:', err);
  res.status(500).json({ error: 'Unexpected server error.' });
});

async function startServer() {
  const httpServer = http.createServer(app);
  attachWebSocketServer(httpServer);

  if (process.env['NODE_ENV'] !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`International Fan Chat listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
