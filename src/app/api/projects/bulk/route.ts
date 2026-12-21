import { NextResponse } from 'next/server';
import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { emitToProject, emitToDepartment } from '@/lib/socket-server';
import { applyRateLimit } from '@/lib/rateLimit';
import { SECURITY_HEADERS } from '@/lib/security';

const ALLOWED_ACTIONS = new Set(['STATUS_CHANGE', 'ASSIGN_DEPT', 'ASSIGN_LEAD']);
const ALLOWED_STATUSES = new Set([
  'PENDING_APPROVAL', 'APPROVED', 'IN_PROGRESS', 'ON_HOLD',
  'SUPPORT_REQUIRED', 'COMPLETED', 'OVER', 'REJECTED', 'DECOMMISSIONED',
]);
const MAX_BULK_IDS = 100;

export async function POST(req: Request) {
  try {
    const rateLimit = applyRateLimit(req, { maxHits: 20, windowMs: 60 * 1000, keyPrefix: 'projects_bulk' });
    if (!rateLimit.isAllowed) return rateLimit.response!;

    const session = await getAuthSession();
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: SECURITY_HEADERS });

    if (session.role !== 'ADMIN' && session.role !== 'HOD') {
      return NextResponse.json(
        { error: 'Forbidden: Insufficient privileges for bulk operations' },
        { status: 403, headers: SECURITY_HEADERS }
      );
    }

    const body = await req.json().catch(() => ({}));
    const { projectIds, action, value, reason } = body;

    if (!Array.isArray(projectIds) || projectIds.length === 0 || !action || !value) {
      return NextResponse.json({ error: 'projectIds, action, and value are required' }, { status: 400, headers: SECURITY_HEADERS });
    }
    if (projectIds.length > MAX_BULK_IDS) {
      return NextResponse.json({ error: `Bulk operations are limited to ${MAX_BULK_IDS} projects per request` }, { status: 400, headers: SECURITY_HEADERS });
    }
    if (!ALLOWED_ACTIONS.has(action)) {
      return NextResponse.json({ error: 'Invalid bulk action' }, { status: 400, headers: SECURITY_HEADERS });
    }
    if (action === 'STATUS_CHANGE' && !ALLOWED_STATUSES.has(value)) {
      return NextResponse.json({ error: 'Invalid target project status' }, { status: 400, headers: SECURITY_HEADERS });
    }

    if (action === 'ASSIGN_DEPT') {
      if (session.role !== 'ADMIN') {
        return NextResponse.json({ error: 'Forbidden: Only Admin can bulk reassign departments' }, { status: 403, headers: SECURITY_HEADERS });
      }
      const targetDept = await db.department.findUnique({ where: { id: value }, select: { id: true, status: true } });
      if (!targetDept || targetDept.status === 'DECOMMISSIONED') {
        return NextResponse.json({ error: 'Target department does not exist or is decommissioned' }, { status: 400, headers: SECURITY_HEADERS });
      }
    }

    const updatedProjects: any[] = [];
    const uniqueIds = [...new Set(projectIds.filter((id): id is string => typeof id === 'string' && id.length > 0))];

    for (const id of uniqueIds) {
      const project = await db.project.findUnique({ where: { id } });
      if (!project) continue;

      const isAdmin = session.role === 'ADMIN';
      const isHodOfDept = session.role === 'HOD' && session.departmentId === project.departmentId;
      if (!isAdmin && !isHodOfDept) continue;

      if (action === 'STATUS_CHANGE') {
        const updated = await db.project.update({
          where: { id },
          data: {
            status: value,
            version: { increment: 1 },
            ...(reason ? { supportRequiredNote: String(reason).slice(0, 500) } : {}),
          },
        });

        await db.activityLog.create({
          data: {
            entityType: 'project',
            entityId: id,
            action: 'bulk_status_changed',
            actorId: session.id,
            meta: JSON.stringify({ from: project.status, to: value, reason }),
          },
        });

        emitToProject(id, 'project:updated', { project: updated });
        emitToDepartment(project.departmentId, 'project:updated', { project: updated });
        updatedProjects.push(updated);
      } else if (action === 'ASSIGN_DEPT' && isAdmin) {
        const updated = await db.project.update({
          where: { id },
          data: {
            departmentId: value,
            version: { increment: 1 },
          },
        });

        await db.activityLog.create({
          data: {
            entityType: 'project',
            entityId: id,
            action: 'bulk_dept_assigned',
            actorId: session.id,
            meta: JSON.stringify({ from: project.departmentId, to: value }),
          },
        });

        emitToProject(id, 'project:updated', { project: updated });
        updatedProjects.push(updated);
      } else if (action === 'ASSIGN_LEAD') {
        const leadUser = await db.user.findUnique({
          where: { id: value },
          select: { id: true, isActive: true, departmentId: true },
        });
        if (!leadUser || !leadUser.isActive) continue;
        if (!isAdmin && leadUser.departmentId !== session.departmentId) continue;

        await db.projectMember.updateMany({
          where: { projectId: id },
          data: { isLead: false },
        });

        await db.projectMember.upsert({
          where: { projectId_userId: { projectId: id, userId: value } },
          update: { isLead: true },
          create: { projectId: id, userId: value, isLead: true, addedVia: 'assigned' },
        });

        const updated = await db.project.update({
          where: { id },
          data: { pointOfContactId: value, version: { increment: 1 } },
        });

        await db.activityLog.create({
          data: {
            entityType: 'project',
            entityId: id,
            action: 'bulk_lead_assigned',
            actorId: session.id,
            meta: JSON.stringify({ leadUserId: value }),
          },
        });

        emitToProject(id, 'project:updated', { project: updated });
        updatedProjects.push(updated);
      }
    }

    return NextResponse.json(
      { success: true, count: updatedProjects.length, projects: updatedProjects },
      { headers: SECURITY_HEADERS }
    );
  } catch (error) {
    console.error('Bulk project error:', error);
    return NextResponse.json({ error: 'Bulk operation failed' }, { status: 500, headers: SECURITY_HEADERS });
  }
}
