import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq, sql } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';

export type DbUser = typeof users.$inferSelect;

export interface AuthRequest extends Request {
  firebaseUser?: DecodedIdToken;
  dbUser?: DbUser;
}

import { OWNER_ADMIN_EMAILS, isOwnerEmail } from '../lib/owner.ts';

export { OWNER_ADMIN_EMAILS, isOwnerEmail };

function sanitizeUsername(base: string, suffix: string): string {
  const clean = base
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 18);
  const root = clean.length >= 3 ? clean : 'fan';
  return `${root}_${suffix.slice(0, 5).toLowerCase()}`;
}

export async function syncFirebaseUser(decoded: DecodedIdToken): Promise<DbUser> {
  const existing = await db.select().from(users).where(eq(users.uid, decoded.uid)).limit(1);
  if (existing[0]) {
    const ownerMatch = isOwnerEmail(existing[0].email) || isOwnerEmail(decoded.email);
    if (
      ownerMatch &&
      (!existing[0].isPremium || !existing[0].isAdmin || !existing[0].isVerified)
    ) {
      const [upgraded] = await db
        .update(users)
        .set({
          email: decoded.email ?? existing[0].email,
          isPremium: true,
          isAdmin: true,
          isVerified: true,
          updatedAt: new Date(),
        })
        .where(eq(users.id, existing[0].id))
        .returning();
      return upgraded ?? existing[0];
    }
    return existing[0];
  }

  const email = decoded.email ?? '';
  const displayName = (decoded.name ?? email.split('@')[0] ?? 'IFC Fan').slice(0, 50);
  const username = sanitizeUsername(email.split('@')[0] ?? displayName, decoded.uid);

  const [updatedCount] = await db.select({ cnt: sql<number>`count(*)::int` }).from(users);
  const isOwner = isOwnerEmail(email);
  const isOwnerOrFirst = isOwner || (updatedCount?.cnt ?? 0) === 0;

  const inserted = await db
    .insert(users)
    .values({
      uid: decoded.uid,
      email,
      username,
      displayName,
      avatarUrl: decoded.picture ?? null,
      isAdmin: isOwnerOrFirst,
      isVerified: isOwnerOrFirst,
      isPremium: isOwner,
      ageTier: isOwnerOrFirst ? 'ADULT' : 'TEEN_13_15',
      isPrivate: !isOwnerOrFirst,
      spendingEnabled: isOwnerOrFirst,
      dmPermission: isOwnerOrFirst ? 'EVERYONE' : 'MUTUALS_ONLY',
      onboardingComplete: false,
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: { email },
    })
    .returning();

  return inserted[0];
}

export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sign in required.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Sign in required.' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.firebaseUser = decoded;
    const dbUser = await syncFirebaseUser(decoded);
    if (dbUser.accountStatus === 'BANNED') {
      res.status(403).json({ error: 'This account has been suspended for safety violations.' });
      return;
    }
    req.dbUser = dbUser;
    next();
  } catch (err) {
    console.error('Auth verification error:', err);
    res.status(401).json({ error: 'Invalid or expired session.' });
  }
}

export async function optionalAuth(req: AuthRequest, _res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token) {
      try {
        const decoded = await adminAuth.verifyIdToken(token);
        req.firebaseUser = decoded;
        req.dbUser = await syncFirebaseUser(decoded);
      } catch {
        // Guest access continues silently
      }
    }
  }
  next();
}

export function requireAdmin(req: AuthRequest, res: Response, next: NextFunction): void {
  if (!req.dbUser?.isAdmin) {
    res.status(403).json({ error: 'Admin access required.' });
    return;
  }
  next();
}
