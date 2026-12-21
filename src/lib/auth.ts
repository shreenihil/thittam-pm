import { cookies } from 'next/headers';
import bcrypt from 'bcryptjs';
import { db } from './db';
import { UserSession } from './types';
import { generateCryptographicToken } from './security';
import { env } from './env';

export const COOKIE_NAME = process.env.NODE_ENV === 'production' ? '__Host-thittam_session' : 'thittam_session';
export const SESSION_EXPIRY_MS = env.sessionExpiryMs; // configurable, default 7 days
export const INACTIVITY_TIMEOUT_MS = env.sessionInactivityMs; // configurable, default 30 minutes
export const BCRYPT_COST_FACTOR = 12;

export async function hashPassword(password: string): Promise<string> {
  return await bcrypt.hash(password, BCRYPT_COST_FACTOR);
}

export async function comparePassword(password: string, hash: string): Promise<boolean> {
  return await bcrypt.compare(password, hash);
}

/**
 * Creates a server-side session in DB and sets the secure HttpOnly cookie
 */
export async function createServerSession(userId: string): Promise<string> {
  const sessionToken = generateCryptographicToken();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + env.sessionExpiryMs);

  await db.session.create({
    data: {
      sessionToken,
      userId,
      expiresAt,
      lastActiveAt: now,
    },
  });

  const cookieStore = cookies();
  cookieStore.set(COOKIE_NAME, sessionToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    expires: expiresAt,
  });

  return sessionToken;
}

/**
 * Validates session token against database store with configurable inactivity timeout
 */
export async function getAuthSession(): Promise<UserSession | null> {
  const cookieStore = cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return null;

  const dbSession = await db.session.findUnique({
    where: { sessionToken: token },
    include: {
      user: {
        include: { department: true, team: true },
      },
    },
  });

  if (!dbSession) return null;

  const now = new Date();

  if (now > dbSession.expiresAt) {
    await db.session.delete({ where: { id: dbSession.id } }).catch(() => {});
    cookieStore.delete(COOKIE_NAME);
    return null;
  }

  const inactivityMs = now.getTime() - dbSession.lastActiveAt.getTime();
  if (inactivityMs > env.sessionInactivityMs) {
    await db.session.delete({ where: { id: dbSession.id } }).catch(() => {});
    cookieStore.delete(COOKIE_NAME);
    return null;
  }

  if (!dbSession.user || !dbSession.user.isActive) return null;

  if (dbSession.user.lockoutUntil && dbSession.user.lockoutUntil > now) {
    return null;
  }

  // Non-blocking update of lastActiveAt timestamp on valid navigation
  db.session.update({
    where: { id: dbSession.id },
    data: { lastActiveAt: now },
  }).catch(() => {});

  const user = dbSession.user;
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role as any,
    designation: user.designation,
    departmentId: user.departmentId,
    departmentName: user.department?.name || null,
    teamId: user.teamId,
    teamName: user.team?.name || null,
    mustResetPassword: user.mustResetPassword,
    weeklyCapacityHours: user.weeklyCapacityHours,
  };
}

/**
 * Revokes all sessions for a user (on logout or password change)
 */
export async function revokeUserSessions(userId: string) {
  await db.session.deleteMany({ where: { userId } }).catch(() => {});
  const cookieStore = cookies();
  cookieStore.delete(COOKIE_NAME);
}

/**
 * Clears current session cookie and revokes database session
 */
export async function clearSessionCookie() {
  const cookieStore = cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;

  if (token) {
    await db.session.delete({ where: { sessionToken: token } }).catch(() => {});
  }
  cookieStore.delete(COOKIE_NAME);
}
