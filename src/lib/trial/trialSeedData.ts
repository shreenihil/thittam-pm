import type {
  TrialAuditEntry,
  TrialDepartment,
  TrialProject,
  TrialRoleKey,
  TrialRoleMeta,
  TrialState,
  TrialTask,
  TrialUser,
} from './trialTypes';

export const TRIAL_STORAGE_KEY = 'thittam_trial_sandbox_v1';

/** Deterministic lightweight hash (FNV-1a 32-bit hex) for browser-safe sample audit chaining. */
export function computeChainHash(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (`00000000${(h >>> 0).toString(16)}`).slice(-8) +
    (`00000000${((h ^ 0x9e3779b9) >>> 0).toString(16)}`).slice(-8);
}

export const TRIAL_ROLES: TrialRoleMeta[] = [
  {
    key: 'ADMIN',
    label: 'Super Admin / Owner',
    badge: 'ADMIN',
    description: 'Full workspace, allowlist, hash-chained audit logs, budgets, settings',
    defaultUserId: 'u-admin-1',
    capabilities: ['All departments & projects', 'Domain allowlist & SSO', 'Audit chain verification', 'Budgets & automations'],
  },
  {
    key: 'HR',
    label: 'HR Manager',
    badge: 'HR',
    description: 'User directory, invites, onboarding status, capacity heatmaps',
    defaultUserId: 'u-hr-1',
    capabilities: ['Invite demo users', 'Onboarding status', 'Capacity heatmaps', 'Simulated email toasts'],
  },
  {
    key: 'HOD',
    label: 'HOD / Head of Department',
    badge: 'HOD — Engineering',
    description: 'Department-scoped projects, workload, approvals, reports',
    defaultUserId: 'u-hod-eng',
    capabilities: ['Engineering scope only', 'Approve/reject proposals', 'Department workload', 'Dept reports'],
  },
  {
    key: 'PM',
    label: 'Project Manager',
    badge: 'PM',
    description: 'Project CRUD, sprints, Kanban WIP limits, Gantt dependencies, budgets',
    defaultUserId: 'u-pm-1',
    capabilities: ['Create/edit projects', 'WIP limit controls', 'Sprint & dependency view', 'Budget tracking'],
  },
  {
    key: 'MEMBER',
    label: 'Team Member',
    badge: 'MEMBER',
    description: 'Assigned tasks, subtasks, comments/@mentions, time logger, personal views',
    defaultUserId: 'u-mem-1',
    capabilities: ['Update assigned tasks', 'Toggle subtasks', 'Comment with @mentions', 'Log hours'],
  },
  {
    key: 'VIEWER',
    label: 'Viewer / Guest',
    badge: 'VIEWER',
    description: 'Read-only shared views, dashboards, wiki; mutating controls disabled',
    defaultUserId: 'u-view-1',
    capabilities: ['Read dashboards', 'Browse public projects', 'Read wiki pages', 'All writes return 403'],
  },
];

export const ROLE_CHECKLISTS: Record<TrialRoleKey, { id: string; text: string }[]> = {
  ADMIN: [
    { id: 'adm-1', text: 'Inspect hash-chained Audit Logs tab' },
    { id: 'adm-2', text: 'Update workspace allowlist in Settings' },
    { id: 'adm-3', text: 'Toggle an Automation and run a mock trigger' },
    { id: 'adm-4', text: 'Switch Role to Viewer to verify 403 blocks' },
  ],
  HR: [
    { id: 'hr-1', text: 'Open Users & Capacity heatmap' },
    { id: 'hr-2', text: 'Invite a new @example-demo.local member' },
    { id: 'hr-3', text: 'Update onboarding status of an invited user' },
    { id: 'hr-4', text: 'Check simulated email toast log' },
  ],
  HOD: [
    { id: 'hod-1', text: 'Review Engineering-scoped projects' },
    { id: 'hod-2', text: 'Approve or hold pending project proposal' },
    { id: 'hod-3', text: 'Check Engineering workload utilization' },
    { id: 'hod-4', text: 'Try editing Admin settings to see 403 guard' },
  ],
  PM: [
    { id: 'pm-1', text: 'Create a new synthetic project' },
    { id: 'pm-2', text: 'Move a task across Kanban WIP columns' },
    { id: 'pm-3', text: 'Inspect task dependencies on Gantt view' },
    { id: 'pm-4', text: 'Upload a mock file attachment metadata' },
  ],
  MEMBER: [
    { id: 'mem-1', text: 'Toggle a subtask on your assigned task' },
    { id: 'mem-2', text: 'Post a comment with @mention' },
    { id: 'mem-3', text: 'Log time against an active task' },
    { id: 'mem-4', text: 'Check overdue & today filters' },
  ],
  VIEWER: [
    { id: 'vw-1', text: 'Explore executive dashboard metrics' },
    { id: 'vw-2', text: 'Read shared Wiki pages' },
    { id: 'vw-3', text: 'Confirm mutating controls are disabled' },
    { id: 'vw-4', text: 'Attempt a write action (verifies 403 guard)' },
  ],
};

function offsetDate(days: number): string {
  const d = new Date('2026-12-21T09:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function buildAuditChain(seedRows: Array<{ ts: string; email: string; role: TrialRoleKey; action: string; target: string }>): TrialAuditEntry[] {
  let prevHash = '0000000000000000';
  return seedRows.map((row, idx) => {
    const seq = idx + 1;
    const hash = computeChainHash(`${seq}|${row.ts}|${row.email}|${row.role}|${row.action}|${row.target}|${prevHash}`);
    const entry: TrialAuditEntry = {
      id: `aud-${seq}`,
      seq,
      timestamp: row.ts,
      actorEmail: row.email,
      actorRole: row.role,
      action: row.action,
      target: row.target,
      prevHash,
      hash,
    };
    prevHash = hash;
    return entry;
  });
}

export function createInitialTrialState(initialRole: TrialRoleKey = 'ADMIN'): TrialState {
  const departments: TrialDepartment[] = [
    { id: 'dept-eng', name: 'Engineering', code: 'ENG', headId: 'u-hod-eng', budgetUsd: 420000, spentUsd: 286400 },
    { id: 'dept-prd', name: 'Product & Design', code: 'PRD', headId: 'u-hod-prd', budgetUsd: 210000, spentUsd: 134800 },
    { id: 'dept-mkt', name: 'Marketing', code: 'MKT', headId: 'u-hod-mkt', budgetUsd: 180000, spentUsd: 118500 },
    { id: 'dept-hr', name: 'Human Resources', code: 'HR', headId: 'u-hr-1', budgetUsd: 120000, spentUsd: 74200 },
  ];

  const users: TrialUser[] = [
    { id: 'u-admin-1', name: 'Asha Patel', email: 'asha.owner@example-demo.local', role: 'ADMIN', designation: 'VP Operations', departmentId: 'dept-eng', weeklyCapacityHours: 40, allocatedHours: 28, onboardingStatus: 'COMPLETED', active: true },
    { id: 'u-hr-1', name: 'Marcus Reed', email: 'marcus.hr@example-demo.local', role: 'HR', designation: 'HR Manager', departmentId: 'dept-hr', weeklyCapacityHours: 40, allocatedHours: 32, onboardingStatus: 'COMPLETED', active: true },
    { id: 'u-hod-eng', name: 'Priya Nair', email: 'priya.eng@example-demo.local', role: 'HOD', designation: 'Head of Engineering', departmentId: 'dept-eng', weeklyCapacityHours: 40, allocatedHours: 36, onboardingStatus: 'COMPLETED', active: true },
    { id: 'u-hod-prd', name: 'Daniel Kim', email: 'daniel.prd@example-demo.local', role: 'HOD', designation: 'Head of Product', departmentId: 'dept-prd', weeklyCapacityHours: 40, allocatedHours: 34, onboardingStatus: 'COMPLETED', active: true },
    { id: 'u-hod-mkt', name: 'Elena Gomez', email: 'elena.mkt@example-demo.local', role: 'HOD', designation: 'Marketing Director', departmentId: 'dept-mkt', weeklyCapacityHours: 40, allocatedHours: 30, onboardingStatus: 'COMPLETED', active: true },
    { id: 'u-pm-1', name: 'Noah Bennett', email: 'noah.pm@example-demo.local', role: 'PM', designation: 'Senior PM', departmentId: 'dept-eng', weeklyCapacityHours: 40, allocatedHours: 38, onboardingStatus: 'COMPLETED', active: true },
    { id: 'u-pm-2', name: 'Sophia Chen', email: 'sophia.pm@example-demo.local', role: 'PM', designation: 'Product PM', departmentId: 'dept-prd', weeklyCapacityHours: 40, allocatedHours: 31, onboardingStatus: 'COMPLETED', active: true },
    { id: 'u-mem-1', name: 'Rohan Kulkarni', email: 'rohan.dev@example-demo.local', role: 'MEMBER', designation: 'Staff Engineer', departmentId: 'dept-eng', weeklyCapacityHours: 40, allocatedHours: 42, onboardingStatus: 'COMPLETED', active: true },
    { id: 'u-mem-2', name: 'Hannah Brooks', email: 'hannah.dev@example-demo.local', role: 'MEMBER', designation: 'Backend Engineer', departmentId: 'dept-eng', weeklyCapacityHours: 40, allocatedHours: 35, onboardingStatus: 'COMPLETED', active: true },
    { id: 'u-mem-3', name: 'Liam OConnor', email: 'liam.ux@example-demo.local', role: 'MEMBER', designation: 'Product Designer', departmentId: 'dept-prd', weeklyCapacityHours: 40, allocatedHours: 29, onboardingStatus: 'COMPLETED', active: true },
    { id: 'u-mem-4', name: 'Zara Hassan', email: 'zara.mkt@example-demo.local', role: 'MEMBER', designation: 'Growth Specialist', departmentId: 'dept-mkt', weeklyCapacityHours: 40, allocatedHours: 37, onboardingStatus: 'COMPLETED', active: true },
    { id: 'u-mem-5', name: 'Kenji Sato', email: 'kenji.qa@example-demo.local', role: 'MEMBER', designation: 'QA Engineer', departmentId: 'dept-eng', weeklyCapacityHours: 32, allocatedHours: 26, onboardingStatus: 'IN_PROGRESS', active: true },
    { id: 'u-mem-6', name: 'Mei Lin', email: 'mei.hr@example-demo.local', role: 'MEMBER', designation: 'People Ops', departmentId: 'dept-hr', weeklyCapacityHours: 40, allocatedHours: 22, onboardingStatus: 'INVITED', active: true },
    { id: 'u-view-1', name: 'Sam Carter', email: 'sam.guest@example-demo.local', role: 'VIEWER', designation: 'External Observer', departmentId: 'dept-mkt', weeklyCapacityHours: 0, allocatedHours: 0, onboardingStatus: 'COMPLETED', active: true },
  ];

  const projects: TrialProject[] = [
    {
      id: 'prj-eng-1',
      key: 'ENG',
      name: 'Cloud Platform v4',
      description: 'Multi-region reliability, zero-downtime deploys, and SSO hardening.',
      visibility: 'PUBLIC',
      status: 'ACTIVE',
      departmentId: 'dept-eng',
      managerId: 'u-pm-1',
      budgetUsd: 240000,
      spentUsd: 168500,
      wipLimit: 6,
      progress: 68,
      milestones: [
        { id: 'ms-1', title: 'Auth Gateway Cutover', dueDate: offsetDate(-5), completed: true },
        { id: 'ms-2', title: 'Load Test 5k RPS', dueDate: offsetDate(7), completed: false },
        { id: 'ms-3', title: 'GA Release Freeze', dueDate: offsetDate(21), completed: false },
      ],
      sprints: [
        { id: 'sp-eng-1', name: 'Sprint 13 (Closed)', status: 'CLOSED', startDate: offsetDate(-28), endDate: offsetDate(-15), goal: 'Core API latency <120ms' },
        { id: 'sp-eng-2', name: 'Sprint 14 (Active)', status: 'ACTIVE', startDate: offsetDate(-14), endDate: offsetDate(0), goal: 'RBAC audit & observability' },
      ],
    },
    {
      id: 'prj-prd-1',
      key: 'PRD',
      name: 'Design System 2.0',
      description: 'Accessible WCAG AA tokens, data grid primitives, and mobile navigation.',
      visibility: 'DEPARTMENT',
      status: 'ACTIVE',
      departmentId: 'dept-prd',
      managerId: 'u-pm-2',
      budgetUsd: 115000,
      spentUsd: 72400,
      wipLimit: 5,
      progress: 54,
      milestones: [
        { id: 'ms-4', title: 'Token Audit Signoff', dueDate: offsetDate(2), completed: false },
        { id: 'ms-5', title: 'Component Library v2', dueDate: offsetDate(18), completed: false },
      ],
      sprints: [
        { id: 'sp-prd-1', name: 'Design Sprint 6', status: 'ACTIVE', startDate: offsetDate(-10), endDate: offsetDate(4), goal: 'Keyboard focus & contrast' },
      ],
    },
    {
      id: 'prj-mkt-1',
      key: 'MKT',
      name: 'Q1 Enterprise Launch',
      description: 'Analyst briefings, interactive sandbox campaign, and partner kits.',
      visibility: 'PUBLIC',
      status: 'ACTIVE',
      departmentId: 'dept-mkt',
      managerId: 'u-hod-mkt',
      budgetUsd: 95000,
      spentUsd: 64000,
      wipLimit: 4,
      progress: 61,
      milestones: [
        { id: 'ms-6', title: 'Demo Video Lock', dueDate: offsetDate(0), completed: false },
        { id: 'ms-7', title: 'Press Embargo Lift', dueDate: offsetDate(14), completed: false },
      ],
      sprints: [
        { id: 'sp-mkt-1', name: 'Launch Wave A', status: 'ACTIVE', startDate: offsetDate(-7), endDate: offsetDate(7), goal: 'Landing copy & sales deck' },
      ],
    },
    {
      id: 'prj-hr-1',
      key: 'HR',
      name: 'Global Onboarding Revamp',
      description: 'Automated Day-1 checklists, security training, and laptop provisioning.',
      visibility: 'PRIVATE',
      status: 'PENDING_APPROVAL',
      departmentId: 'dept-hr',
      managerId: 'u-hr-1',
      budgetUsd: 62000,
      spentUsd: 18900,
      wipLimit: 4,
      progress: 32,
      milestones: [
        { id: 'ms-8', title: 'Policy Handbook v3', dueDate: offsetDate(10), completed: false },
      ],
      sprints: [
        { id: 'sp-hr-1', name: 'Onboarding Phase 1', status: 'PLANNED', startDate: offsetDate(3), endDate: offsetDate(17), goal: 'Checklist automation' },
      ],
    },
    {
      id: 'prj-eng-2',
      key: 'LEG',
      name: 'Legacy Monolith Sunset',
      description: 'Archived migration project retained for historical reporting.',
      visibility: 'DEPARTMENT',
      status: 'ARCHIVED',
      departmentId: 'dept-eng',
      managerId: 'u-hod-eng',
      budgetUsd: 80000,
      spentUsd: 78500,
      wipLimit: 3,
      progress: 100,
      milestones: [
        { id: 'ms-9', title: 'Read-Only Cutover', dueDate: offsetDate(-40), completed: true },
      ],
      sprints: [
        { id: 'sp-leg-1', name: 'Final Sunset', status: 'CLOSED', startDate: offsetDate(-55), endDate: offsetDate(-40), goal: 'Archive logs & decommission' },
      ],
    },
  ];

  // Generate 48 deterministic synthetic tasks across the 5 projects
  const engTitles = [
    'Enforce strict CSP headers', 'Tune Postgres connection pool', 'Add OpenTelemetry spans',
    'Migrate session store to Redis', 'Rotate S3 bucket IAM policy', 'Implement webhook HMAC signing',
    'Benchmark search query plan', 'Patch CSRF token rotation', 'Audit role escalation guards',
    'Build zero-downtime health gate', 'Fix websocket reconnect jitter', 'Optimize Kanban drag perf',
    'Add GDPR export streaming', 'Verify backup restore script', 'Harden rate-limit buckets',
    'Add retry jitter to job queue',
  ];
  const prdTitles = [
    'Define WCAG AA color tokens', 'Design mobile drawer pattern', 'Audit keyboard tab order',
    'Create empty-state illustrations', 'Refactor status badge matrix', 'Spec Gantt zoom controls',
    'Prototype bulk action bar', 'Document spacing scale v2', 'Update modal focus trap',
    'Test high-contrast theme',
  ];
  const mktTitles = [
    'Finalize Q1 press release', 'Draft enterprise case study', 'Build analyst briefing deck',
    'QA interactive sandbox tour', 'Publish security whitepaper', 'Coordinate partner webinar',
    'Launch LinkedIn ad variants', 'Refresh pricing FAQ page', 'Review brand compliance',
    'Track UTM funnel attribution',
  ];
  const hrTitles = [
    'Update Day-1 IT checklist', 'Schedule SOC2 training cohort', 'Draft remote stipend policy',
    'Audit contractor offboarding', 'Standardize interview rubrics', 'Launch Q1 pulse survey',
    'Refresh benefits summary PDF', 'Verify emergency contact flow',
  ];
  const legTitles = [
    'Freeze legacy write traffic', 'Archive final SQL snapshot', 'Notify remaining API consumers', 'Decommission staging VM',
  ];

  const statuses: TrialTask['status'][] = ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'];
  const priorities: TrialTask['priority'][] = ['URGENT', 'HIGH', 'MEDIUM', 'LOW'];
  const tasks: TrialTask[] = [];

  const pushGroup = (
    titles: string[],
    prefix: string,
    projectId: string,
    sprintId: string | null,
    assignees: string[],
    component: string,
    startNum: number,
    forceDone = false
  ) => {
    titles.forEach((title, i) => {
      const id = `t-${prefix.toLowerCase()}-${startNum + i}`;
      const status: TrialTask['status'] = forceDone ? 'DONE' : statuses[(i + startNum) % statuses.length];
      const priority: TrialTask['priority'] = priorities[(i * 3 + 1) % priorities.length];
      const dueOffset = forceDone ? -35 + i : (i === 0 ? -4 : i === 1 ? 0 : (i % 14) - 2);
      const est = 4 + ((i * 2) % 12);
      const logged = status === 'DONE' ? est : status === 'TODO' ? 0 : Math.floor(est / 2);
      tasks.push({
        id,
        key: `${prefix}-${startNum + i}`,
        projectId,
        sprintId,
        title,
        status,
        priority,
        assigneeId: assignees[i % assignees.length],
        dueDate: offsetDate(dueOffset),
        estimateHours: est,
        loggedHours: logged,
        dependsOn: i > 0 && i % 3 === 0 ? [`t-${prefix.toLowerCase()}-${startNum + i - 1}`] : [],
        subtasks: [
          { id: `${id}-s1`, title: 'Review acceptance criteria', done: status !== 'TODO' },
          { id: `${id}-s2`, title: 'Peer verification & signoff', done: status === 'DONE' },
        ],
        customFields: {
          component,
          risk: i % 5 === 0 ? 'HIGH' : i % 2 === 0 ? 'MEDIUM' : 'LOW',
          storyPoints: [1, 2, 3, 5, 8][i % 5],
        },
      });
    });
  };

  pushGroup(engTitles, 'ENG', 'prj-eng-1', 'sp-eng-2', ['u-mem-1', 'u-mem-2', 'u-mem-5', 'u-hod-eng'], 'Platform', 101);
  pushGroup(prdTitles, 'PRD', 'prj-prd-1', 'sp-prd-1', ['u-mem-3', 'u-pm-2', 'u-hod-prd'], 'Design System', 301);
  pushGroup(mktTitles, 'MKT', 'prj-mkt-1', 'sp-mkt-1', ['u-mem-4', 'u-hod-mkt'], 'Campaign', 201);
  pushGroup(hrTitles, 'HR', 'prj-hr-1', 'sp-hr-1', ['u-hr-1', 'u-mem-6'], 'People Ops', 401);
  pushGroup(legTitles, 'LEG', 'prj-eng-2', 'sp-leg-1', ['u-hod-eng', 'u-mem-2'], 'Archive', 501, true);

  const roleMeta = TRIAL_ROLES.find((r) => r.key === initialRole) || TRIAL_ROLES[0];

  return {
    version: 1,
    activeRole: roleMeta.key,
    activeUserId: roleMeta.defaultUserId,
    workspaceName: 'Acme Demo Corp',
    settings: {
      workspaceName: 'Acme Demo Corp',
      allowlistDomains: ['example-demo.local'],
      enforceSso: true,
      retentionDays: 365,
    },
    departments,
    users,
    projects,
    tasks,
    comments: [
      { id: 'c-1', taskId: 't-eng-101', authorId: 'u-hod-eng', body: '@rohan.dev please confirm WS origins pass CSP.', mentions: ['u-mem-1'], createdAt: '2026-12-20T10:15:00Z' },
      { id: 'c-2', taskId: 't-eng-101', authorId: 'u-mem-1', body: 'Verified wss: and ws: directives cleanly.', mentions: [], createdAt: '2026-12-20T11:02:00Z' },
      { id: 'c-3', taskId: 't-mkt-204', authorId: 'u-hod-mkt', body: '@zara.mkt sandbox demo screenshots look sharp!', mentions: ['u-mem-4'], createdAt: '2026-12-21T07:45:00Z' },
      { id: 'c-4', taskId: 't-prd-301', authorId: 'u-mem-3', body: 'Contrast checked at 4.8:1 across dark glass cards.', mentions: [], createdAt: '2026-12-21T08:10:00Z' },
    ],
    notifications: [
      { id: 'n-1', type: 'MENTION', message: 'Priya Nair mentioned you in ENG-101', read: false, createdAt: '2026-12-21T08:30:00Z' },
      { id: 'n-2', type: 'APPROVAL', message: 'Project "Global Onboarding Revamp" awaits approval', read: false, createdAt: '2026-12-21T07:10:00Z' },
      { id: 'n-3', type: 'SYSTEM', message: 'Trial Sandbox active — all outbound side effects mocked', read: true, createdAt: '2026-12-21T06:00:00Z' },
    ],
    timeLogs: [
      { id: 'tl-1', taskId: 't-eng-101', userId: 'u-mem-1', hours: 3.5, note: 'Header audit & verification', loggedAt: offsetDate(-1) },
      { id: 'tl-2', taskId: 't-eng-102', userId: 'u-mem-2', hours: 4.0, note: 'Pool stress test', loggedAt: offsetDate(0) },
      { id: 'tl-3', taskId: 't-mkt-204', userId: 'u-mem-4', hours: 2.5, note: 'Demo script dry-run', loggedAt: offsetDate(0) },
      { id: 'tl-4', taskId: 't-prd-301', userId: 'u-mem-3', hours: 5.0, note: 'WCAG token sweep', loggedAt: offsetDate(-2) },
    ],
    files: [
      { id: 'f-1', key: 'mock-arch-v4.pdf', name: 'Cloud-Platform-v4-Architecture.pdf', mimeType: 'application/pdf', sizeBytes: 1842310, projectId: 'prj-eng-1', uploadedById: 'u-pm-1', uploadedAt: '2026-12-18T14:20:00Z', mock: true },
      { id: 'f-2', key: 'mock-tokens.json', name: 'design-tokens-v2.json', mimeType: 'application/json', sizeBytes: 48210, projectId: 'prj-prd-1', uploadedById: 'u-mem-3', uploadedAt: '2026-12-19T09:15:00Z', mock: true },
      { id: 'f-3', key: 'mock-launch-deck.pptx', name: 'Q1-Enterprise-Launch.pptx', mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', sizeBytes: 3920110, projectId: 'prj-mkt-1', uploadedById: 'u-hod-mkt', uploadedAt: '2026-12-20T16:40:00Z', mock: true },
    ],
    wikiPages: [
      { id: 'w-1', title: 'Security & RBAC Handbook', departmentId: 'dept-eng', updatedById: 'u-admin-1', updatedAt: '2026-12-19', content: 'All mutating actions require explicit role verification. Zero hardcoded credentials permitted.' },
      { id: 'w-2', title: 'Engineering Release Checklist', departmentId: 'dept-eng', updatedById: 'u-hod-eng', updatedAt: '2026-12-20', content: '1. Green CI typecheck/lint/tests.\n2. Pre-migration DB backup.\n3. Verify /api/ready post-deploy.' },
      { id: 'w-3', title: 'Brand & Campaign Guidelines', departmentId: 'dept-mkt', updatedById: 'u-hod-mkt', updatedAt: '2026-12-18', content: 'Use Acme Demo Corp approved palettes and sandbox screenshots for Q1 announcements.' },
      { id: 'w-4', title: 'Employee Onboarding Playbook', departmentId: 'dept-hr', updatedById: 'u-hr-1', updatedAt: '2026-12-17', content: 'Day 1: SSO setup, security briefing, buddy assignment, first-sprint goal review.' },
    ],
    automations: [
      { id: 'aut-1', name: 'Escalate Overdue Urgent Tasks', trigger: 'task.due < today && priority == URGENT', action: 'notify_hod (simulated email)', enabled: true, lastRunAt: '2026-12-21T08:00:00Z', mockRuns: 14 },
      { id: 'aut-2', name: 'Webhook on Approval Complete', trigger: 'project.status == ACTIVE', action: 'POST webhook (mock logged)', enabled: true, lastRunAt: '2026-12-20T15:10:00Z', mockRuns: 6 },
      { id: 'aut-3', name: 'Welcome Email on Invite', trigger: 'user.created', action: 'send_email (toast only)', enabled: true, lastRunAt: '2026-12-19T11:30:00Z', mockRuns: 9 },
      { id: 'aut-4', name: 'Auto-Archive Closed Sprints', trigger: 'sprint.closed + 30d', action: 'archive_project_flag', enabled: false, lastRunAt: '2026-12-10T00:00:00Z', mockRuns: 2 },
    ],
    auditLogs: buildAuditChain([
      { ts: '2026-12-19T09:00:00Z', email: 'asha.owner@example-demo.local', role: 'ADMIN', action: 'workspace.allowlist.updated', target: 'example-demo.local' },
      { ts: '2026-12-19T11:30:00Z', email: 'marcus.hr@example-demo.local', role: 'HR', action: 'user.invited', target: 'mei.hr@example-demo.local' },
      { ts: '2026-12-20T14:05:00Z', email: 'priya.eng@example-demo.local', role: 'HOD', action: 'sprint.started', target: 'Sprint 14 (Active)' },
      { ts: '2026-12-20T16:40:00Z', email: 'noah.pm@example-demo.local', role: 'PM', action: 'file.mock_uploaded', target: 'Cloud-Platform-v4-Architecture.pdf' },
      { ts: '2026-12-21T08:15:00Z', email: 'asha.owner@example-demo.local', role: 'ADMIN', action: 'sandbox.initialized', target: 'Acme Demo Corp' },
    ]),
    sideEffectLogs: [
      { id: 'se-1', kind: 'PING', summary: 'Outbound telemetry, OAuth & real API calls blocked in sandbox.', timestamp: '2026-12-21T09:00:00Z' },
    ],
    checklistProgress: {},
  };
}
