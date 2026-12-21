export type TrialRoleKey =
  | 'ADMIN'
  | 'HR'
  | 'HOD'
  | 'PM'
  | 'MEMBER'
  | 'VIEWER';

export interface TrialRoleMeta {
  key: TrialRoleKey;
  label: string;
  badge: string;
  description: string;
  defaultUserId: string;
  capabilities: string[];
}

export interface TrialDepartment {
  id: string;
  name: string;
  code: string;
  headId: string;
  budgetUsd: number;
  spentUsd: number;
}

export interface TrialUser {
  id: string;
  name: string;
  email: string; // Always @example-demo.local
  role: TrialRoleKey;
  designation: string;
  departmentId: string;
  weeklyCapacityHours: number;
  allocatedHours: number;
  onboardingStatus: 'COMPLETED' | 'IN_PROGRESS' | 'INVITED';
  active: boolean;
}

export interface TrialMilestone {
  id: string;
  title: string;
  dueDate: string;
  completed: boolean;
}

export interface TrialSprint {
  id: string;
  name: string;
  status: 'ACTIVE' | 'CLOSED' | 'PLANNED';
  startDate: string;
  endDate: string;
  goal: string;
}

export interface TrialProject {
  id: string;
  key: string;
  name: string;
  description: string;
  visibility: 'PUBLIC' | 'DEPARTMENT' | 'PRIVATE';
  status: 'ACTIVE' | 'PENDING_APPROVAL' | 'ON_HOLD' | 'ARCHIVED';
  departmentId: string;
  managerId: string;
  budgetUsd: number;
  spentUsd: number;
  wipLimit: number;
  progress: number;
  milestones: TrialMilestone[];
  sprints: TrialSprint[];
}

export interface TrialSubtask {
  id: string;
  title: string;
  done: boolean;
}

export interface TrialTask {
  id: string;
  key: string;
  projectId: string;
  sprintId: string | null;
  title: string;
  status: 'TODO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'DONE';
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  assigneeId: string;
  dueDate: string;
  estimateHours: number;
  loggedHours: number;
  dependsOn: string[];
  subtasks: TrialSubtask[];
  customFields: {
    component: string;
    risk: 'LOW' | 'MEDIUM' | 'HIGH';
    storyPoints: number;
  };
}

export interface TrialComment {
  id: string;
  taskId: string;
  authorId: string;
  body: string;
  mentions: string[];
  createdAt: string;
}

export interface TrialNotification {
  id: string;
  message: string;
  type: 'MENTION' | 'APPROVAL' | 'SYSTEM' | 'TIME_LOG';
  read: boolean;
  createdAt: string;
}

export interface TrialTimeLog {
  id: string;
  taskId: string;
  userId: string;
  hours: number;
  note: string;
  loggedAt: string;
}

export interface TrialFileMeta {
  id: string;
  key: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  projectId: string;
  uploadedById: string;
  uploadedAt: string;
  mock: true;
}

export interface TrialWikiPage {
  id: string;
  title: string;
  departmentId: string | null;
  updatedById: string;
  updatedAt: string;
  content: string;
}

export interface TrialAutomation {
  id: string;
  name: string;
  trigger: string;
  action: string;
  enabled: boolean;
  lastRunAt: string;
  mockRuns: number;
}

export interface TrialAuditEntry {
  id: string;
  seq: number;
  timestamp: string;
  actorEmail: string;
  actorRole: TrialRoleKey;
  action: string;
  target: string;
  prevHash: string;
  hash: string;
}

export interface TrialSettings {
  workspaceName: string;
  allowlistDomains: string[];
  enforceSso: boolean;
  retentionDays: number;
}

export interface TrialSideEffectLog {
  id: string;
  kind: 'EMAIL' | 'WEBHOOK' | 'UPLOAD' | 'PING';
  summary: string;
  timestamp: string;
}

export interface TrialState {
  version: 1;
  activeRole: TrialRoleKey;
  activeUserId: string;
  workspaceName: string;
  settings: TrialSettings;
  departments: TrialDepartment[];
  users: TrialUser[];
  projects: TrialProject[];
  tasks: TrialTask[];
  comments: TrialComment[];
  notifications: TrialNotification[];
  timeLogs: TrialTimeLog[];
  files: TrialFileMeta[];
  wikiPages: TrialWikiPage[];
  automations: TrialAutomation[];
  auditLogs: TrialAuditEntry[];
  sideEffectLogs: TrialSideEffectLog[];
  checklistProgress: Record<string, string[]>;
}

/**
 * Storage Adapter interface aligned with src/lib/storage.ts semantics.
 * Real adapter persists to S3/disk; TrialSandboxAdapter persists only to
 * in-memory + ephemeral sessionStorage under thittam_trial_sandbox_v1.
 */
export interface StorageAdapter {
  storeFile(storageKey: string, data: Uint8Array | Buffer, mimeType: string, meta?: { projectId?: string; fileName?: string; actorId?: string }): Promise<'s3' | 'local' | 'sandbox'>;
  readStoredFile(storageKey: string): Promise<Uint8Array | Buffer | null>;
  deleteStoredFile(storageKey: string): Promise<void>;
}

export interface SandboxResult<T = unknown> {
  ok: boolean;
  status: number;
  error?: string;
  toast?: string;
  data?: T;
}
