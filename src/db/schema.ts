import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export interface MediaAttachment {
  mediaType: 'IMAGE' | 'VIDEO' | 'GIF';
  url: string;
  altText?: string;
  durationSeconds?: number;
}

export interface StickerDef {
  code: string;
  label: string;
  variant: 'heart' | 'star' | 'wave' | 'note' | 'crown' | 'spark' | 'mic' | 'confetti' | 'globe' | 'ticket';
  color: string;
  accent: string;
}

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull(),
    username: text('username').notNull().unique(),
    displayName: text('display_name').notNull(),
    bio: text('bio').notNull().default(''),
    avatarUrl: text('avatar_url'),
    bannerUrl: text('banner_url'),
    websiteUrl: text('website_url'),
    isPrivate: boolean('is_private').notNull().default(false),
    isVerified: boolean('is_verified').notNull().default(false),
    isPremium: boolean('is_premium').notNull().default(false),
    isAdmin: boolean('is_admin').notNull().default(false),
    ageTier: text('age_tier').notNull().default('TEEN_13_15'),
    dateOfBirth: text('date_of_birth'),
    countryCode: text('country_code').notNull().default('IN'),
    currencyCode: text('currency_code').notNull().default('INR'),
    preferredLanguage: text('preferred_language').notNull().default('en'),
    autoTranslatePosts: boolean('auto_translate_posts').notNull().default(true),
    autoTranslateComments: boolean('auto_translate_comments').notNull().default(true),
    autoTranslateChat: boolean('auto_translate_chat').notNull().default(false),
    dmPermission: text('dm_permission').notNull().default('EVERYONE'),
    allowQuotePosts: boolean('allow_quote_posts').notNull().default(true),
    hideSensitiveMedia: boolean('hide_sensitive_media').notNull().default(true),
    showOnlineStatus: boolean('show_online_status').notNull().default(true),
    pushNotifications: boolean('push_notifications').notNull().default(true),
    parentEmail: text('parent_email'),
    parentConsentStatus: text('parent_consent_status').notNull().default('NOT_REQUIRED'),
    spendingEnabled: boolean('spending_enabled').notNull().default(true),
    monthlySpendCapInr: integer('monthly_spend_cap_inr'),
    accountStatus: text('account_status').notNull().default('ACTIVE'),
    onboardingComplete: boolean('onboarding_complete').notNull().default(false),
    followerCount: integer('follower_count').notNull().default(0),
    followingCount: integer('following_count').notNull().default(0),
    postCount: integer('post_count').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('users_username_idx').on(t.username),
    index('users_status_idx').on(t.accountStatus),
  ]
);

export const parentalConsents = pgTable('parental_consents', {
  id: serial('id').primaryKey(),
  childUserId: integer('child_user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  parentEmail: text('parent_email').notNull(),
  otpHash: text('otp_hash').notNull(),
  status: text('status').notNull().default('PENDING'),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  verifiedAt: timestamp('verified_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const follows = pgTable(
  'follows',
  {
    followerId: integer('follower_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    followingId: integer('following_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('ACCEPTED'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.followerId, t.followingId] }),
    index('follows_following_idx').on(t.followingId, t.status),
  ]
);

export const communities = pgTable(
  'communities',
  {
    id: serial('id').primaryKey(),
    slug: text('slug').notNull().unique(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    rules: text('rules').notNull().default(''),
    avatarUrl: text('avatar_url'),
    bannerUrl: text('banner_url'),
    ownerId: integer('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    visibility: text('visibility').notNull().default('PUBLIC'),
    joinApprovalRequired: boolean('join_approval_required').notNull().default(false),
    minAgeTier: text('min_age_tier').notNull().default('TEEN_13_15'),
    isNsfw: boolean('is_nsfw').notNull().default(false),
    maxMembers: integer('max_members').notNull().default(50000),
    memberCount: integer('member_count').notNull().default(1),
    slowModeSeconds: integer('slow_mode_seconds').notNull().default(0),
    primaryLanguage: text('primary_language').notNull().default('en'),
    isFrozen: boolean('is_frozen').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('communities_visibility_members_idx').on(t.visibility, t.memberCount)]
);

export const communityMembers = pgTable(
  'community_members',
  {
    communityId: integer('community_id')
      .notNull()
      .references(() => communities.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role').notNull().default('MEMBER'),
    isApproved: boolean('is_approved').notNull().default(true),
    mutedUntil: timestamp('muted_until', { withTimezone: true }),
    bannedAt: timestamp('banned_at', { withTimezone: true }),
    joinedAt: timestamp('joined_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.communityId, t.userId] }),
    index('community_members_user_idx').on(t.userId, t.isApproved),
  ]
);

export const communityInvites = pgTable('community_invites', {
  id: serial('id').primaryKey(),
  communityId: integer('community_id')
    .notNull()
    .references(() => communities.id, { onDelete: 'cascade' }),
  createdById: integer('created_by_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  code: text('code').notNull().unique(),
  maxUses: integer('max_uses'),
  useCount: integer('use_count').notNull().default(0),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const posts = pgTable(
  'posts',
  {
    id: serial('id').primaryKey(),
    authorId: integer('author_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    communityId: integer('community_id').references(() => communities.id, { onDelete: 'cascade' }),
    postType: text('post_type').notNull().default('ORIGINAL'),
    visibility: text('visibility').notNull().default('PUBLIC'),
    repostOfId: integer('repost_of_id'),
    caption: text('caption').notNull().default(''),
    originalLanguage: text('original_language').notNull().default('en'),
    mediaJson: jsonb('media_json').$type<MediaAttachment[]>().notNull().default([]),
    hashtagsJson: jsonb('hashtags_json').$type<string[]>().notNull().default([]),
    isNsfw: boolean('is_nsfw').notNull().default(false),
    isPinned: boolean('is_pinned').notNull().default(false),
    commentsDisabled: boolean('comments_disabled').notNull().default(false),
    likeCount: integer('like_count').notNull().default(0),
    commentCount: integer('comment_count').notNull().default(0),
    repostCount: integer('repost_count').notNull().default(0),
    quoteCount: integer('quote_count').notNull().default(0),
    shareCount: integer('share_count').notNull().default(0),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('posts_author_created_idx').on(t.authorId, t.createdAt),
    index('posts_community_created_idx').on(t.communityId, t.createdAt),
    index('posts_visibility_created_idx').on(t.visibility, t.createdAt),
  ]
);

export const postLikes = pgTable(
  'post_likes',
  {
    postId: integer('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.postId, t.userId] })]
);

export const postBookmarks = pgTable(
  'post_bookmarks',
  {
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    postId: integer('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.postId] })]
);

export const postShares = pgTable('post_shares', {
  id: serial('id').primaryKey(),
  postId: integer('post_id')
    .notNull()
    .references(() => posts.id, { onDelete: 'cascade' }),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  channel: text('channel').notNull().default('COPY_LINK'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const postComments = pgTable(
  'post_comments',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    authorId: integer('author_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    parentCommentId: integer('parent_comment_id'),
    content: text('content').notNull(),
    originalLanguage: text('original_language').notNull().default('en'),
    likeCount: integer('like_count').notNull().default(0),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('post_comments_post_idx').on(t.postId, t.createdAt)]
);

export const commentLikes = pgTable(
  'comment_likes',
  {
    commentId: integer('comment_id')
      .notNull()
      .references(() => postComments.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.commentId, t.userId] })]
);

export const conversations = pgTable('conversations', {
  id: serial('id').primaryKey(),
  type: text('type').notNull(), // DIRECT, GROUP, COMMUNITY_CHAT
  directKey: text('direct_key').unique(),
  communityId: integer('community_id').references(() => communities.id, { onDelete: 'cascade' }),
  title: text('title'),
  lastMessageAt: timestamp('last_message_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const conversationParticipants = pgTable(
  'conversation_participants',
  {
    conversationId: integer('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role').notNull().default('MEMBER'),
    lastReadAt: timestamp('last_read_at', { withTimezone: true }),
    joinedAt: timestamp('joined_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.conversationId, t.userId] })]
);

export const messages = pgTable(
  'messages',
  {
    id: serial('id').primaryKey(),
    conversationId: integer('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    senderId: integer('sender_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    messageType: text('message_type').notNull().default('TEXT'),
    body: text('body').notNull().default(''),
    originalLanguage: text('original_language').notNull().default('en'),
    stickerCode: text('sticker_code'),
    attachmentUrl: text('attachment_url'),
    attachmentType: text('attachment_type'),
    replyToMessageId: integer('reply_to_message_id'),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('messages_conv_created_idx').on(t.conversationId, t.createdAt)]
);

export const contentTranslations = pgTable(
  'content_translations',
  {
    id: serial('id').primaryKey(),
    targetType: text('target_type').notNull(), // POST, COMMENT, MESSAGE
    targetId: integer('target_id').notNull(),
    targetLanguage: text('target_language').notNull(),
    sourceLanguage: text('source_language').notNull(),
    sourceTextHash: text('source_text_hash').notNull(),
    translatedText: text('translated_text').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('content_translations_unique_idx').on(
      t.targetType,
      t.targetId,
      t.targetLanguage,
      t.sourceTextHash
    ),
  ]
);

export const stickerPacks = pgTable('sticker_packs', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  accessType: text('access_type').notNull().default('FREE'), // FREE, PREMIUM_ONLY
  isAnimated: boolean('is_animated').notNull().default(false),
  sortOrder: integer('sort_order').notNull().default(0),
  stickersJson: jsonb('stickers_json').$type<StickerDef[]>().notNull().default([]),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const userStickerPacks = pgTable(
  'user_sticker_packs',
  {
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    packId: integer('pack_id')
      .notNull()
      .references(() => stickerPacks.id, { onDelete: 'cascade' }),
    unlockedAt: timestamp('unlocked_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.packId] })]
);

export const subscriptions = pgTable(
  'subscriptions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    planCode: text('plan_code').notNull().default('IFC_PREMIUM_MONTHLY'),
    status: text('status').notNull().default('CREATED'),
    provider: text('provider').notNull().default('RAZORPAY_SANDBOX'),
    providerSubscriptionId: text('provider_subscription_id').unique(),
    countryCode: text('country_code').notNull().default('IN'),
    currencyCode: text('currency_code').notNull().default('INR'),
    amountMinor: integer('amount_minor').notNull().default(10000),
    preferredMethod: text('preferred_method').notNull().default('UPI_GPAY'),
    isTestMode: boolean('is_test_mode').notNull().default(true),
    currentPeriodStart: timestamp('current_period_start', { withTimezone: true }).notNull(),
    currentPeriodEnd: timestamp('current_period_end', { withTimezone: true }).notNull(),
    cancelAtPeriodEnd: boolean('cancel_at_period_end').notNull().default(false),
    canceledAt: timestamp('canceled_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('subscriptions_user_status_idx').on(t.userId, t.status)]
);

export const paymentTransactions = pgTable('payment_transactions', {
  id: serial('id').primaryKey(),
  subscriptionId: integer('subscription_id').references(() => subscriptions.id, {
    onDelete: 'set null',
  }),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  provider: text('provider').notNull().default('RAZORPAY_SANDBOX'),
  providerPaymentId: text('provider_payment_id').notNull().unique(),
  currencyCode: text('currency_code').notNull().default('INR'),
  amountMinor: integer('amount_minor').notNull().default(10000),
  status: text('status').notNull().default('CAPTURED'),
  paymentMethodLabel: text('payment_method_label').notNull(),
  failureReason: text('failure_reason'),
  isTestMode: boolean('is_test_mode').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    recipientId: integer('recipient_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    actorId: integer('actor_id').references(() => users.id, { onDelete: 'set null' }),
    type: text('type').notNull(),
    entityType: text('entity_type'),
    entityId: integer('entity_id'),
    message: text('message').notNull().default(''),
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('notifications_recipient_idx').on(t.recipientId, t.isRead, t.createdAt)]
);

export const userBlocks = pgTable(
  'user_blocks',
  {
    blockerId: integer('blocker_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    blockedId: integer('blocked_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.blockerId, t.blockedId] })]
);

export const userMutes = pgTable(
  'user_mutes',
  {
    muterId: integer('muter_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    mutedId: integer('muted_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.muterId, t.mutedId] })]
);

export const contentReports = pgTable('content_reports', {
  id: serial('id').primaryKey(),
  reporterId: integer('reporter_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  reportedUserId: integer('reported_user_id').references(() => users.id, { onDelete: 'set null' }),
  targetType: text('target_type').notNull(), // POST, COMMENT, USER, COMMUNITY, MESSAGE
  targetId: integer('target_id').notNull(),
  reason: text('reason').notNull(),
  details: text('details').notNull().default(''),
  riskLevel: text('risk_level').notNull().default('MEDIUM'),
  status: text('status').notNull().default('OPEN'),
  resolvedById: integer('resolved_by_id').references(() => users.id, { onDelete: 'set null' }),
  resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const adminAuditLogs = pgTable('admin_audit_logs', {
  id: serial('id').primaryKey(),
  adminId: integer('admin_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  action: text('action').notNull(),
  targetType: text('target_type').notNull(),
  targetId: integer('target_id').notNull(),
  details: text('details').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});
