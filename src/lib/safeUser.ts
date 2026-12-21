/**
 * Explicit Prisma select projection for User records returned by API routes.
 * Prevents leaking passwordHash, failedLoginAttempts, lockoutUntil, or tokens.
 */
export const SAFE_USER_SELECT = {
  id: true,
  name: true,
  email: true,
  role: true,
  designation: true,
  departmentId: true,
  teamId: true,
  weeklyCapacityHours: true,
  isActive: true,
  mustResetPassword: true,
  createdAt: true,
} as const;

export const SAFE_USER_MINIMAL_SELECT = {
  id: true,
  name: true,
  email: true,
  role: true,
  designation: true,
  departmentId: true,
  teamId: true,
  isActive: true,
} as const;

export function sanitizeUser<T extends Record<string, any>>(user: T | null | undefined) {
  if (!user) return null;
  const { passwordHash, failedLoginAttempts, lockoutUntil, ...safe } = user as Record<string, any>;
  void passwordHash;
  void failedLoginAttempts;
  void lockoutUntil;
  return safe;
}
