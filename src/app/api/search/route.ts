import { NextResponse } from 'next/server';
import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { applyRateLimit } from '@/lib/rateLimit';
import { SECURITY_HEADERS } from '@/lib/security';

export async function GET(req: Request) {
  const rateLimit = applyRateLimit(req, { maxHits: 60, windowMs: 60 * 1000, keyPrefix: 'search' });
  if (!rateLimit.isAllowed) return rateLimit.response!;

  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: SECURITY_HEADERS });

  // External roles are excluded from internal global search (per AUDIT_REPORT.md)
  if (session.role === 'CLIENT' || session.role === 'CONTRACTOR') {
    return NextResponse.json({ projects: [], tasks: [] }, { headers: SECURITY_HEADERS });
  }

  const { searchParams } = new URL(req.url);
  const rawQuery = searchParams.get('q')?.trim() || '';
  const query = rawQuery.slice(0, 100);

  if (!query || query.length < 2) {
    return NextResponse.json({ projects: [], tasks: [] }, { headers: SECURITY_HEADERS });
  }

  const projectSearchFilter = {
    OR: [
      { title: { contains: query } },
      { projectNumber: { contains: query } },
      { description: { contains: query } },
    ],
  };

  const taskSearchFilter = {
    OR: [
      { title: { contains: query } },
      { taskNumber: { contains: query } },
      { description: { contains: query } },
    ],
  };

  // Combine search filter AND role-scoped access filter so query is NEVER overwritten
  const projectAnd: any[] = [projectSearchFilter];
  const taskAnd: any[] = [taskSearchFilter];

  if (session.role === 'HOD' || session.role === 'TEAM_LEAD') {
    projectAnd.push({ departmentId: session.departmentId || '__none__' });
    taskAnd.push({ project: { departmentId: session.departmentId || '__none__' } });
  } else if (session.role === 'EMPLOYEE' || session.role === 'INTERN' || session.role === 'HR') {
    projectAnd.push({
      OR: [
        { createdById: session.id },
        { pointOfContactId: session.id },
        { members: { some: { userId: session.id } } },
      ],
    });
    taskAnd.push({
      OR: [
        { assigneeId: session.id },
        { project: { members: { some: { userId: session.id } } } },
      ],
    });
  }

  const [projects, tasks] = await Promise.all([
    db.project.findMany({
      where: { AND: projectAnd },
      take: 10,
      select: {
        id: true,
        projectNumber: true,
        title: true,
        status: true,
      },
    }),
    db.task.findMany({
      where: { AND: taskAnd },
      take: 10,
      select: {
        id: true,
        taskNumber: true,
        title: true,
        status: true,
        projectId: true,
      },
    }),
  ]);

  return NextResponse.json({ projects, tasks }, { headers: SECURITY_HEADERS });
}
