import {
  TRIAL_ROLES,
  TRIAL_STORAGE_KEY,
  computeChainHash,
  createInitialTrialState,
} from './trialSeedData';
import type {
  SandboxResult,
  StorageAdapter,
  TrialProject,
  TrialRoleKey,
  TrialSideEffectLog,
  TrialState,
  TrialTask,
  TrialUser,
} from './trialTypes';

const hasSessionStorage = () => typeof window !== 'undefined' && typeof window.sessionStorage !== 'undefined';

/**
 * Isolated Trial Sandbox Adapter.
 * Implements StorageAdapter using only in-memory + ephemeral sessionStorage
 * under `thittam_trial_sandbox_v1`. Never touches real DB, localStorage, cookies,
 * JWTs, S3, disk storage, or outbound networks.
 */
export class TrialSandboxAdapter implements StorageAdapter {
  private memory: TrialState;
  private fileBlobs = new Map<string, Uint8Array>();

  constructor(initialRole: TrialRoleKey = 'ADMIN') {
    this.memory = this.loadFromSession() ?? createInitialTrialState(initialRole);
    this.persist();
  }

  private loadFromSession(): TrialState | null {
    if (!hasSessionStorage()) return null;
    try {
      const raw = window.sessionStorage.getItem(TRIAL_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as TrialState;
      if (parsed && parsed.version === 1 && Array.isArray(parsed.projects)) {
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  }

  private persist() {
    if (!hasSessionStorage()) return;
    try {
      window.sessionStorage.setItem(TRIAL_STORAGE_KEY, JSON.stringify(this.memory));
    } catch {
      // Ignore quota errors in ephemeral sandbox
    }
  }

  getState(): TrialState {
    return this.memory;
  }

  getActiveUser(): TrialUser {
    return this.memory.users.find((u) => u.id === this.memory.activeUserId) ?? this.memory.users[0];
  }

  private logSideEffect(kind: TrialSideEffectLog['kind'], summary: string) {
    this.memory.sideEffectLogs.unshift({
      id: `se-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind,
      summary,
      timestamp: new Date().toISOString(),
    });
    if (this.memory.sideEffectLogs.length > 50) this.memory.sideEffectLogs.length = 50;
  }

  private appendAudit(action: string, target: string) {
    const actor = this.getActiveUser();
    const prev = this.memory.auditLogs[this.memory.auditLogs.length - 1];
    const prevHash = prev?.hash ?? '0000000000000000';
    const seq = (prev?.seq ?? 0) + 1;
    const timestamp = new Date().toISOString();
    const hash = computeChainHash(`${seq}|${timestamp}|${actor.email}|${this.memory.activeRole}|${action}|${target}|${prevHash}`);
    this.memory.auditLogs.push({
      id: `aud-${seq}`,
      seq,
      timestamp,
      actorEmail: actor.email,
      actorRole: this.memory.activeRole,
      action,
      target,
      prevHash,
      hash,
    });
  }

  verifyAuditChain(): { intact: boolean; count: number; brokenAt?: number } {
    let expectedPrev = '0000000000000000';
    for (const entry of this.memory.auditLogs) {
      if (entry.prevHash !== expectedPrev) {
        return { intact: false, count: this.memory.auditLogs.length, brokenAt: entry.seq };
      }
      const recomputed = computeChainHash(
        `${entry.seq}|${entry.timestamp}|${entry.actorEmail}|${entry.actorRole}|${entry.action}|${entry.target}|${entry.prevHash}`
      );
      if (recomputed !== entry.hash) {
        return { intact: false, count: this.memory.auditLogs.length, brokenAt: entry.seq };
      }
      expectedPrev = entry.hash;
    }
    return { intact: true, count: this.memory.auditLogs.length };
  }

  // ---- StorageAdapter Interface (mock metadata only; zero S3/disk writes) ----
  async storeFile(
    storageKey: string,
    data: Uint8Array | Buffer,
    mimeType: string,
    meta?: { projectId?: string; fileName?: string; actorId?: string }
  ): Promise<'sandbox'> {
    if (this.memory.activeRole === 'VIEWER') {
      throw Object.assign(new Error('403 Forbidden: Viewers cannot upload files in Trial Mode'), { status: 403 });
    }
    this.fileBlobs.set(storageKey, new Uint8Array(data));
    const fileName = meta?.fileName || storageKey;
    const projectId = meta?.projectId || this.memory.projects[0]?.id || 'prj-eng-1';
    this.memory.files.unshift({
      id: `f-${Date.now()}`,
      key: storageKey,
      name: fileName,
      mimeType: mimeType || 'application/octet-stream',
      sizeBytes: data.byteLength,
      projectId,
      uploadedById: meta?.actorId || this.getActiveUser().id,
      uploadedAt: new Date().toISOString(),
      mock: true,
    });
    this.logSideEffect('UPLOAD', `Mock file metadata saved for "${fileName}" (${data.byteLength} bytes). No disk/S3 write.`);
    this.appendAudit('file.mock_uploaded', fileName);
    this.persist();
    return 'sandbox';
  }

  async readStoredFile(storageKey: string): Promise<Uint8Array | null> {
    return this.fileBlobs.get(storageKey) ?? null;
  }

  async deleteStoredFile(storageKey: string): Promise<void> {
    if (this.memory.activeRole === 'VIEWER') {
      throw Object.assign(new Error('403 Forbidden: Viewers cannot delete files'), { status: 403 });
    }
    this.fileBlobs.delete(storageKey);
    this.memory.files = this.memory.files.filter((f) => f.key !== storageKey);
    this.appendAudit('file.mock_deleted', storageKey);
    this.persist();
  }

  // ---- Role Switching / Reset / Exit ----
  switchRole(role: TrialRoleKey): TrialState {
    const meta = TRIAL_ROLES.find((r) => r.key === role) ?? TRIAL_ROLES[0];
    this.memory.activeRole = meta.key;
    this.memory.activeUserId = meta.defaultUserId;
    this.appendAudit('trial.role_switched', meta.badge);
    this.persist();
    return this.memory;
  }

  resetData(): TrialState {
    const keepRole = this.memory.activeRole;
    this.fileBlobs.clear();
    this.memory = createInitialTrialState(keepRole);
    this.logSideEffect('PING', 'Sample data reset to deterministic initial seed.');
    this.persist();
    return this.memory;
  }

  clear(): void {
    this.fileBlobs.clear();
    if (hasSessionStorage()) {
      try {
        window.sessionStorage.removeItem(TRIAL_STORAGE_KEY);
      } catch {
        // ignore
      }
    }
  }

  // ---- Role-Scoped Queries ----
  getVisibleProjects(): TrialProject[] {
    const role = this.memory.activeRole;
    const user = this.getActiveUser();
    if (role === 'ADMIN' || role === 'HR') return this.memory.projects;
    if (role === 'HOD' || role === 'PM') {
      return this.memory.projects.filter(
        (p) => p.visibility === 'PUBLIC' || p.departmentId === user.departmentId || p.managerId === user.id
      );
    }
    if (role === 'VIEWER') {
      return this.memory.projects.filter((p) => p.visibility === 'PUBLIC' && p.status !== 'ARCHIVED');
    }
    // MEMBER
    return this.memory.projects.filter(
      (p) => p.visibility === 'PUBLIC' || p.departmentId === user.departmentId
    );
  }

  getVisibleTasks(): TrialTask[] {
    const projectIds = new Set(this.getVisibleProjects().map((p) => p.id));
    if (this.memory.activeRole === 'MEMBER') {
      const uid = this.getActiveUser().id;
      return this.memory.tasks.filter((t) => t.assigneeId === uid || projectIds.has(t.projectId));
    }
    return this.memory.tasks.filter((t) => projectIds.has(t.projectId));
  }

  // ---- RBAC-Enforced Mutations ----
  createProject(input: { name: string; key: string; departmentId: string; budgetUsd: number; visibility: TrialProject['visibility'] }): SandboxResult<TrialProject> {
    if (!['ADMIN', 'HOD', 'PM'].includes(this.memory.activeRole)) {
      return { ok: false, status: 403, error: `403 Forbidden: Role ${this.memory.activeRole} cannot create projects.` };
    }
    const cleanName = input.name.trim();
    const cleanKey = input.key.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5) || 'PRJ';
    if (!cleanName) return { ok: false, status: 400, error: 'Project name is required.' };
    if (this.memory.activeRole === 'HOD' && input.departmentId !== this.getActiveUser().departmentId) {
      return { ok: false, status: 403, error: '403 Forbidden: HOD can only create projects in Engineering.' };
    }
    const project: TrialProject = {
      id: `prj-${Date.now()}`,
      key: cleanKey,
      name: cleanName,
      description: 'Created inside isolated Trial Sandbox.',
      visibility: input.visibility,
      status: this.memory.activeRole === 'PM' ? 'PENDING_APPROVAL' : 'ACTIVE',
      departmentId: input.departmentId,
      managerId: this.getActiveUser().id,
      budgetUsd: Math.max(0, Number(input.budgetUsd) || 0),
      spentUsd: 0,
      wipLimit: 5,
      progress: 0,
      milestones: [],
      sprints: [],
    };
    this.memory.projects.unshift(project);
    this.appendAudit('project.created', project.name);
    this.logSideEffect('WEBHOOK', `Mock webhook queued: project.created (${project.key})`);
    this.persist();
    return { ok: true, status: 201, data: project, toast: `Project "${project.name}" created (mock webhook logged).` };
  }

  approveProject(projectId: string, status: 'ACTIVE' | 'ON_HOLD'): SandboxResult {
    if (!['ADMIN', 'HOD'].includes(this.memory.activeRole)) {
      return { ok: false, status: 403, error: `403 Forbidden: Only Admin or HOD can approve/hold projects.` };
    }
    const project = this.memory.projects.find((p) => p.id === projectId);
    if (!project) return { ok: false, status: 404, error: 'Project not found.' };
    project.status = status;
    this.appendAudit(`project.${status.toLowerCase()}`, project.name);
    this.logSideEffect('EMAIL', `Simulated email sent to manager about "${project.name}" -> ${status}`);
    this.persist();
    return { ok: true, status: 200, toast: `"${project.name}" set to ${status} (email simulated).` };
  }

  moveTaskStatus(taskId: string, nextStatus: TrialTask['status']): SandboxResult {
    if (this.memory.activeRole === 'VIEWER') {
      return { ok: false, status: 403, error: '403 Forbidden: Viewer role is strictly read-only.' };
    }
    const task = this.memory.tasks.find((t) => t.id === taskId);
    if (!task) return { ok: false, status: 404, error: 'Task not found.' };
    const project = this.memory.projects.find((p) => p.id === task.projectId);
    if (project?.status === 'ARCHIVED') {
      return { ok: false, status: 403, error: '403 Forbidden: Cannot mutate tasks in an archived project.' };
    }
    if (nextStatus === 'IN_PROGRESS' && project) {
      const inProgressCount = this.memory.tasks.filter((t) => t.projectId === project.id && t.status === 'IN_PROGRESS').length;
      if (inProgressCount >= project.wipLimit && task.status !== 'IN_PROGRESS') {
        this.logSideEffect('PING', `WIP limit warning (${inProgressCount}/${project.wipLimit}) on ${project.key}`);
      }
    }
    task.status = nextStatus;
    this.appendAudit('task.status_changed', `${task.key} -> ${nextStatus}`);
    this.persist();
    return { ok: true, status: 200, toast: `${task.key} moved to ${nextStatus.replace('_', ' ')}.` };
  }

  toggleSubtask(taskId: string, subtaskId: string): SandboxResult {
    if (this.memory.activeRole === 'VIEWER') {
      return { ok: false, status: 403, error: '403 Forbidden: Viewer role cannot update subtasks.' };
    }
    const task = this.memory.tasks.find((t) => t.id === taskId);
    const sub = task?.subtasks.find((s) => s.id === subtaskId);
    if (!task || !sub) return { ok: false, status: 404, error: 'Subtask not found.' };
    sub.done = !sub.done;
    this.appendAudit('subtask.toggled', `${task.key}: ${sub.title}`);
    this.persist();
    return { ok: true, status: 200 };
  }

  addComment(taskId: string, body: string): SandboxResult {
    if (this.memory.activeRole === 'VIEWER') {
      return { ok: false, status: 403, error: '403 Forbidden: Viewer role cannot post comments.' };
    }
    const clean = body.trim();
    if (!clean) return { ok: false, status: 400, error: 'Comment text is required.' };
    const mentioned = this.memory.users
      .filter((u) => clean.toLowerCase().includes(`@${u.email.split('@')[0].toLowerCase()}`))
      .map((u) => u.id);
    this.memory.comments.push({
      id: `c-${Date.now()}`,
      taskId,
      authorId: this.getActiveUser().id,
      body: clean,
      mentions: mentioned,
      createdAt: new Date().toISOString(),
    });
    if (mentioned.length > 0) {
      this.logSideEffect('EMAIL', `Simulated @mention email to ${mentioned.length} demo user(s).`);
    }
    this.appendAudit('comment.added', taskId);
    this.persist();
    return { ok: true, status: 201, toast: mentioned.length ? 'Comment posted (@mention email simulated).' : 'Comment posted.' };
  }

  logTime(taskId: string, hours: number, note: string): SandboxResult {
    if (this.memory.activeRole === 'VIEWER') {
      return { ok: false, status: 403, error: '403 Forbidden: Viewer role cannot log time.' };
    }
    const task = this.memory.tasks.find((t) => t.id === taskId);
    if (!task) return { ok: false, status: 404, error: 'Task not found.' };
    const h = Number(hours);
    if (!Number.isFinite(h) || h <= 0 || h > 24) {
      return { ok: false, status: 400, error: 'Hours must be between 0.25 and 24.' };
    }
    task.loggedHours = Number((task.loggedHours + h).toFixed(2));
    this.memory.timeLogs.unshift({
      id: `tl-${Date.now()}`,
      taskId,
      userId: this.getActiveUser().id,
      hours: h,
      note: note.trim() || 'Sandbox work session',
      loggedAt: new Date().toISOString().slice(0, 10),
    });
    this.appendAudit('time.logged', `${task.key}: ${h}h`);
    this.persist();
    return { ok: true, status: 201, toast: `Logged ${h}h on ${task.key}.` };
  }

  inviteUser(name: string, email: string, role: TrialRoleKey, departmentId: string): SandboxResult<TrialUser> {
    if (!['ADMIN', 'HR'].includes(this.memory.activeRole)) {
      return { ok: false, status: 403, error: `403 Forbidden: Only Admin or HR can invite users.` };
    }
    const cleanEmail = email.trim().toLowerCase();
    if (!name.trim() || !cleanEmail.endsWith('@example-demo.local')) {
      return { ok: false, status: 400, error: 'Demo invites must use @example-demo.local domain.' };
    }
    if (this.memory.users.some((u) => u.email === cleanEmail)) {
      return { ok: false, status: 409, error: 'User email already exists in sandbox.' };
    }
    const newUser: TrialUser = {
      id: `u-${Date.now()}`,
      name: name.trim(),
      email: cleanEmail,
      role,
      designation: role === 'MEMBER' ? 'Team Member' : role,
      departmentId,
      weeklyCapacityHours: role === 'VIEWER' ? 0 : 40,
      allocatedHours: 0,
      onboardingStatus: 'INVITED',
      active: true,
    };
    this.memory.users.push(newUser);
    this.logSideEffect('EMAIL', `Simulated invite email to ${cleanEmail} (no real email sent).`);
    this.appendAudit('user.invited', cleanEmail);
    this.persist();
    return { ok: true, status: 201, data: newUser, toast: `Invited ${cleanEmail} (email simulated).` };
  }

  advanceOnboarding(userId: string): SandboxResult {
    if (!['ADMIN', 'HR'].includes(this.memory.activeRole)) {
      return { ok: false, status: 403, error: '403 Forbidden: Only Admin or HR can update onboarding status.' };
    }
    const user = this.memory.users.find((u) => u.id === userId);
    if (!user) return { ok: false, status: 404, error: 'User not found.' };
    user.onboardingStatus = user.onboardingStatus === 'INVITED' ? 'IN_PROGRESS' : 'COMPLETED';
    this.appendAudit('user.onboarding_updated', `${user.email} -> ${user.onboardingStatus}`);
    this.persist();
    return { ok: true, status: 200, toast: `${user.name} onboarding -> ${user.onboardingStatus}.` };
  }

  toggleAutomation(automationId: string): SandboxResult {
    if (this.memory.activeRole !== 'ADMIN') {
      return { ok: false, status: 403, error: '403 Forbidden: Only Super Admin can manage automations.' };
    }
    const aut = this.memory.automations.find((a) => a.id === automationId);
    if (!aut) return { ok: false, status: 404, error: 'Automation not found.' };
    aut.enabled = !aut.enabled;
    this.appendAudit('automation.toggled', `${aut.name} -> ${aut.enabled ? 'ON' : 'OFF'}`);
    this.persist();
    return { ok: true, status: 200, toast: `${aut.name} ${aut.enabled ? 'enabled' : 'disabled'}.` };
  }

  triggerMockAutomation(automationId: string): SandboxResult {
    if (this.memory.activeRole !== 'ADMIN') {
      return { ok: false, status: 403, error: '403 Forbidden: Only Super Admin can trigger automations.' };
    }
    const aut = this.memory.automations.find((a) => a.id === automationId);
    if (!aut) return { ok: false, status: 404, error: 'Automation not found.' };
    aut.mockRuns += 1;
    aut.lastRunAt = new Date().toISOString();
    this.logSideEffect('WEBHOOK', `Mock automation fired: "${aut.name}" (${aut.action}).`);
    this.appendAudit('automation.mock_run', aut.name);
    this.persist();
    return { ok: true, status: 200, toast: `Mock trigger logged for "${aut.name}".` };
  }

  updateAllowlist(domains: string[]): SandboxResult {
    if (this.memory.activeRole !== 'ADMIN') {
      return { ok: false, status: 403, error: '403 Forbidden: Only Super Admin can edit workspace allowlist & settings.' };
    }
    const cleaned = domains.map((d) => d.trim().toLowerCase()).filter(Boolean);
    if (cleaned.length === 0) return { ok: false, status: 400, error: 'At least one domain is required.' };
    this.memory.settings.allowlistDomains = [...new Set(cleaned)];
    this.appendAudit('workspace.allowlist.updated', this.memory.settings.allowlistDomains.join(', '));
    this.persist();
    return { ok: true, status: 200, toast: 'Workspace allowlist updated inside sandbox.' };
  }

  toggleChecklistItem(role: TrialRoleKey, itemId: string): TrialState {
    const current = new Set(this.memory.checklistProgress[role] || []);
    if (current.has(itemId)) current.delete(itemId);
    else current.add(itemId);
    this.memory.checklistProgress[role] = Array.from(current);
    this.persist();
    return this.memory;
  }

  updateProjectStatus(projectId: string, status: TrialProject['status']): SandboxResult {
    if (!['ADMIN', 'HOD', 'PM'].includes(this.memory.activeRole)) {
      return { ok: false, status: 403, error: `403 Forbidden: Role ${this.memory.activeRole} cannot change project status.` };
    }
    const project = this.memory.projects.find((p) => p.id === projectId);
    if (!project) return { ok: false, status: 404, error: 'Project not found.' };
    if (this.memory.activeRole === 'HOD' && project.departmentId !== this.getActiveUser().departmentId) {
      return { ok: false, status: 403, error: '403 Forbidden: HOD can only modify projects in their own department.' };
    }
    const prev = project.status;
    project.status = status;
    this.appendAudit('project.status_changed', `${project.key}: ${prev} -> ${status}`);
    this.logSideEffect('WEBHOOK', `Mock webhook queued: project.status_changed (${project.key} -> ${status})`);
    this.persist();
    return { ok: true, status: 200, toast: `${project.name} status updated to ${status}.` };
  }

  toggleMilestone(projectId: string, milestoneId: string): SandboxResult {
    if (this.memory.activeRole === 'VIEWER') {
      return { ok: false, status: 403, error: '403 Forbidden: Viewer role is read-only.' };
    }
    const project = this.memory.projects.find((p) => p.id === projectId);
    if (!project) return { ok: false, status: 404, error: 'Project not found.' };
    if (project.status === 'ARCHIVED') {
      return { ok: false, status: 403, error: '403 Forbidden: Cannot modify milestones on an archived project.' };
    }
    const ms = project.milestones.find((m) => m.id === milestoneId);
    if (!ms) return { ok: false, status: 404, error: 'Milestone not found.' };
    ms.completed = !ms.completed;
    this.appendAudit('milestone.toggled', `${project.key}: ${ms.title} -> ${ms.completed ? 'DONE' : 'OPEN'}`);
    this.persist();
    return { ok: true, status: 200, toast: `Milestone "${ms.title}" marked ${ms.completed ? 'completed' : 'open'}.` };
  }

  addMilestone(projectId: string, title: string, dueDate: string): SandboxResult {
    if (!['ADMIN', 'HOD', 'PM'].includes(this.memory.activeRole)) {
      return { ok: false, status: 403, error: `403 Forbidden: Role ${this.memory.activeRole} cannot add milestones.` };
    }
    const project = this.memory.projects.find((p) => p.id === projectId);
    if (!project) return { ok: false, status: 404, error: 'Project not found.' };
    if (project.status === 'ARCHIVED') {
      return { ok: false, status: 403, error: '403 Forbidden: Cannot add milestones to an archived project.' };
    }
    const cleanTitle = title.trim();
    if (!cleanTitle) return { ok: false, status: 400, error: 'Milestone title is required.' };
    const cleanDate = dueDate.trim() || new Date().toISOString().slice(0, 10);
    project.milestones.push({
      id: `ms-${Date.now()}`,
      title: cleanTitle,
      dueDate: cleanDate,
      completed: false,
    });
    this.appendAudit('milestone.created', `${project.key}: ${cleanTitle}`);
    this.persist();
    return { ok: true, status: 201, toast: `Added milestone "${cleanTitle}".` };
  }
}
