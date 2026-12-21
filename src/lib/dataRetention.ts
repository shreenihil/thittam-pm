import { db } from './db';
import { env } from './env';
import { hashPassword } from './auth';
import { generateCryptographicToken } from './security';

/**
 * GDPR data export & right-to-erasure helpers.
 * Anonymizes PII while preserving referential integrity and historical department/audit records.
 */

export async function exportUserPersonalData(userId: string) {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      designation: true,
      weeklyCapacityHours: true,
      isActive: true,
      createdAt: true,
      department: { select: { id: true, name: true } },
      team: { select: { id: true, name: true } },
    },
  });
  if (!user) return null;

  const [assignedTasks, comments, timelineEntries, notifications, supportRequests] = await Promise.all([
    db.task.findMany({
      where: { assigneeId: userId },
      select: { id: true, taskNumber: true, title: true, status: true, priority: true, createdAt: true },
    }),
    db.comment.findMany({
      where: { authorId: userId },
      select: { id: true, body: true, projectId: true, taskId: true, createdAt: true },
    }),
    db.timelineEntry.findMany({
      where: { userId },
      select: { id: true, note: true, entryDate: true, hoursSpent: true },
    }),
    db.notification.findMany({
      where: { userId },
      select: { id: true, type: true, message: true, isRead: true, createdAt: true },
    }),
    db.supportRequest.findMany({
      where: { requestedById: userId },
      select: { id: true, kind: true, reason: true, status: true, createdAt: true },
    }),
  ]);

  return {
    exportedAt: new Date().toISOString(),
    subject: user,
    assignedTasks,
    comments,
    timelineEntries,
    notifications,
    supportRequests,
  };
}

export async function buildAnonymizedUserPayload(userId: string) {
  const randomHash = await hashPassword(generateCryptographicToken(32));
  return {
    name: `Erased User (${userId.slice(-6)})`,
    email: `erased+${userId}@anonymized.invalid`,
    designation: null,
    passwordHash: randomHash,
    isActive: false,
    mustResetPassword: true,
    failedLoginAttempts: 0,
    lockoutUntil: null,
    departmentId: null,
    teamId: null,
  };
}

export async function purgeExpiredSessions() {
  const cutoff = new Date(Date.now() - env.sessionRetentionDays * 24 * 60 * 60 * 1000);
  const res = await db.session.deleteMany({
    where: {
      OR: [{ expiresAt: { lt: new Date() } }, { lastActiveAt: { lt: cutoff } }],
    },
  });
  return res.count;
}
