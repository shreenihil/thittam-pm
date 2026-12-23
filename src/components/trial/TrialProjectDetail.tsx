'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Flag,
  CheckCircle2,
  Circle,
  Calendar,
  Users,
  Clock,
  Paperclip,
  MessageSquare,
  History,
  Lock,
  Plus,
  CheckSquare,
} from 'lucide-react';
import { AvatarChip } from '@/components/ui/AvatarChip';
import type { SandboxResult, TrialProject, TrialState, TrialTask } from '@/lib/trial/trialTypes';

type DetailTab = 'itinerary' | 'tasks' | 'team' | 'timelogs' | 'files' | 'comments' | 'history';

const STATUS_COLS: TrialTask['status'][] = ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'];
const PROJECT_STATUSES: TrialProject['status'][] = ['ACTIVE', 'PENDING_APPROVAL', 'ON_HOLD', 'ARCHIVED'];

const PRIORITY_STYLE: Record<TrialTask['priority'], string> = {
  URGENT: 'border-red-500/40 text-red-300 bg-red-500/10',
  HIGH: 'border-amber-500/40 text-amber-300 bg-amber-500/10',
  MEDIUM: 'border-sky-500/40 text-sky-300 bg-sky-500/10',
  LOW: 'border-white/15 text-gray-300 bg-white/5',
};

interface TrialProjectDetailProps {
  project: TrialProject;
  state: TrialState;
  onBack: () => void;
  onStatusChange: (status: TrialProject['status']) => SandboxResult;
  onToggleMilestone: (milestoneId: string) => SandboxResult;
  onAddMilestone: (title: string, dueDate: string) => SandboxResult;
  onMoveTask: (taskId: string, status: TrialTask['status']) => SandboxResult;
  onOpenTask: (taskId: string) => void;
  onMockUpload: () => void;
  onAddComment: (taskId: string, body: string) => SandboxResult;
  onApplyResult: (res: SandboxResult) => boolean;
}

export const TrialProjectDetail: React.FC<TrialProjectDetailProps> = ({
  project,
  state,
  onBack,
  onStatusChange,
  onToggleMilestone,
  onAddMilestone,
  onMoveTask,
  onOpenTask,
  onMockUpload,
  onAddComment,
  onApplyResult,
}) => {
  const [tab, setTab] = useState<DetailTab>('itinerary');
  const [msTitle, setMsTitle] = useState('');
  const [msDue, setMsDue] = useState('2027-01-15');
  const [commentBody, setCommentBody] = useState('');

  const dept = state.departments.find((d) => d.id === project.departmentId);
  const manager = state.users.find((u) => u.id === project.managerId);

  const projectTasks = useMemo(
    () => state.tasks.filter((t) => t.projectId === project.id),
    [state.tasks, project.id]
  );
  const doneTasks = projectTasks.filter((t) => t.status === 'DONE').length;
  const computedProgress = projectTasks.length > 0 ? Math.round((doneTasks / projectTasks.length) * 100) : project.progress;
  const totalEst = projectTasks.reduce((s, t) => s + t.estimateHours, 0);
  const totalLogged = projectTasks.reduce((s, t) => s + t.loggedHours, 0);
  const budgetPct = project.budgetUsd > 0 ? Math.min(100, Math.round((project.spentUsd / project.budgetUsd) * 100)) : 0;

  const taskIds = useMemo(() => new Set(projectTasks.map((t) => t.id)), [projectTasks]);
  const projectTimeLogs = useMemo(
    () => state.timeLogs.filter((l) => taskIds.has(l.taskId)),
    [state.timeLogs, taskIds]
  );
  const projectFiles = useMemo(
    () => state.files.filter((f) => f.projectId === project.id),
    [state.files, project.id]
  );
  const projectComments = useMemo(
    () => state.comments.filter((c) => taskIds.has(c.taskId)),
    [state.comments, taskIds]
  );
  const teamMembers = useMemo(() => {
    const ids = new Set<string>([project.managerId]);
    projectTasks.forEach((t) => ids.add(t.assigneeId));
    return state.users.filter((u) => ids.has(u.id));
  }, [state.users, project.managerId, projectTasks]);

  const projectAudit = useMemo(
    () => state.auditLogs.filter((a) => a.target.includes(project.key) || a.target.includes(project.name)).slice().reverse(),
    [state.auditLogs, project.key, project.name]
  );

  const isArchived = project.status === 'ARCHIVED';
  const tabs: Array<{ key: DetailTab; label: string; icon: React.ReactNode }> = [
    { key: 'itinerary', label: `Itinerary (${project.milestones.length + project.sprints.length})`, icon: <Flag size={13} /> },
    { key: 'tasks', label: `Tasks (${projectTasks.length})`, icon: <CheckSquare size={13} /> },
    { key: 'team', label: `Team (${teamMembers.length})`, icon: <Users size={13} /> },
    { key: 'timelogs', label: `Time Logs (${projectTimeLogs.length})`, icon: <Clock size={13} /> },
    { key: 'files', label: `Files (${projectFiles.length})`, icon: <Paperclip size={13} /> },
    { key: 'comments', label: `Comments (${projectComments.length})`, icon: <MessageSquare size={13} /> },
    { key: 'history', label: `History (${projectAudit.length})`, icon: <History size={13} /> },
  ];

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-xs font-semibold hover:underline"
        style={{ color: 'var(--text-secondary)' }}
      >
        <ArrowLeft size={14} /> Back to projects
      </button>

      {/* Project Header & Current State */}
      <section className="glass-panel p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
              <span style={{ color: 'var(--action-primary)' }} className="font-semibold">{project.key}</span>
              <span className="px-2 py-0.5 border" style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--badge-radius)' }}>{project.visibility}</span>
              <span style={{ color: 'var(--text-muted)' }}>{dept?.name || 'General'}</span>
            </div>
            <h2 className="text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>{project.name}</h2>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>{project.description}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor="detail-project-status">Project status</label>
            <select
              id="detail-project-status"
              value={project.status}
              onChange={(e) => onApplyResult(onStatusChange(e.target.value as TrialProject['status']))}
              className="border px-2.5 py-1.5 text-xs font-mono"
              style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}
            >
              {PROJECT_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            {project.status === 'PENDING_APPROVAL' && (
              <button
                type="button"
                onClick={() => onApplyResult(onStatusChange('ACTIVE'))}
                className="px-3 py-1.5 text-xs font-semibold"
                style={{ background: 'var(--action-primary)', color: 'var(--action-primary-fg)', borderRadius: 'var(--card-radius)' }}
              >
                Approve
              </button>
            )}
          </div>
        </div>

        {isArchived && (
          <div className="p-2.5 border text-xs flex items-center gap-2" style={{ borderColor: 'var(--border-strong)', color: 'var(--text-muted)', borderRadius: 'var(--card-radius)' }}>
            <Lock size={13} /> Archived project — historical itinerary is preserved read-only.
          </div>
        )}

        {/* Current State KPI strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t tabular-data" style={{ borderColor: 'var(--border-hairline)' }}>
          <div className="space-y-1">
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>Completion</div>
            <div className="text-base font-semibold">{computedProgress}% ({doneTasks}/{projectTasks.length})</div>
            <div className="h-1.5 w-full overflow-hidden" style={{ background: 'var(--surface-overlay)', borderRadius: 'var(--badge-radius)' }}>
              <div className="h-full" style={{ width: `${computedProgress}%`, background: 'var(--action-primary)' }} />
            </div>
          </div>
          <div className="space-y-1">
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>Budget vs spent</div>
            <div className="text-base font-semibold">${project.spentUsd.toLocaleString()} / ${project.budgetUsd.toLocaleString()}</div>
            <div className="h-1.5 w-full overflow-hidden" style={{ background: 'var(--surface-overlay)', borderRadius: 'var(--badge-radius)' }}>
              <div className="h-full" style={{ width: `${budgetPct}%`, background: budgetPct > 90 ? 'var(--status-danger)' : 'var(--status-success)' }} />
            </div>
          </div>
          <div className="space-y-0.5">
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>Hours logged / est.</div>
            <div className="text-base font-semibold">{totalLogged}h / {totalEst}h</div>
            <div className="text-[10px]" style={{ color: 'var(--text-faint)' }}>WIP limit: {project.wipLimit}</div>
          </div>
          <div className="space-y-0.5">
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>Project owner</div>
            <div className="flex items-center gap-2 pt-0.5">
              <AvatarChip name={manager?.name || 'Owner'} size="sm" />
              <span className="text-xs font-medium truncate">{manager?.name || 'Unassigned'}</span>
            </div>
          </div>
        </div>
      </section>

      {/* Itinerary Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto pb-1 border-b" style={{ borderColor: 'var(--border-hairline)' }}>
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border transition-colors"
            style={{
              borderRadius: 'var(--card-radius)',
              background: tab === t.key ? 'var(--surface-overlay)' : 'transparent',
              borderColor: tab === t.key ? 'var(--action-primary)' : 'transparent',
              color: tab === t.key ? 'var(--text-primary)' : 'var(--text-muted)',
            }}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB: ITINERARY (MILESTONES + SPRINTS) */}
      {tab === 'itinerary' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <section className="glass-panel p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider">Milestones</h3>
              <span className="text-[11px] font-mono tabular-data" style={{ color: 'var(--text-muted)' }}>
                {project.milestones.filter((m) => m.completed).length}/{project.milestones.length} done
              </span>
            </div>
            <div className="space-y-2">
              {project.milestones.length === 0 && (
                <p className="text-xs" style={{ color: 'var(--text-faint)' }}>No milestones yet. Add one below.</p>
              )}
              {project.milestones.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onApplyResult(onToggleMilestone(m.id))}
                  className="w-full text-left p-2.5 border flex items-center justify-between gap-2 text-xs hover:bg-white/[0.02]"
                  style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}
                >
                  <span className="flex items-center gap-2">
                    {m.completed ? <CheckCircle2 size={14} style={{ color: 'var(--status-success)' }} /> : <Circle size={14} style={{ color: 'var(--text-faint)' }} />}
                    <span className={m.completed ? 'line-through opacity-60' : 'font-medium'}>{m.title}</span>
                  </span>
                  <span className="font-mono text-[11px] shrink-0 flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
                    <Calendar size={11} /> {m.dueDate}
                  </span>
                </button>
              ))}
            </div>
            {!isArchived && (
              <div className="pt-2 border-t flex flex-wrap gap-2" style={{ borderColor: 'var(--border-hairline)' }}>
                <input value={msTitle} onChange={(e) => setMsTitle(e.target.value)} placeholder="New milestone title" className="flex-1 min-w-[140px] border px-2.5 py-1.5 text-xs" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }} />
                <input type="date" value={msDue} onChange={(e) => setMsDue(e.target.value)} className="border px-2 py-1.5 text-xs font-mono" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }} />
                <button
                  type="button"
                  onClick={() => {
                    if (onApplyResult(onAddMilestone(msTitle, msDue))) setMsTitle('');
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold"
                  style={{ background: 'var(--action-primary)', color: 'var(--action-primary-fg)', borderRadius: 'var(--card-radius)' }}
                >
                  <Plus size={12} /> Add
                </button>
              </div>
            )}
          </section>

          <section className="glass-panel p-4 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider">Sprints & Schedule</h3>
            <div className="space-y-2.5">
              {project.sprints.length === 0 && (
                <p className="text-xs" style={{ color: 'var(--text-faint)' }}>No sprints scheduled.</p>
              )}
              {project.sprints.map((sp) => (
                <div key={sp.id} className="p-3 border space-y-1 text-xs" style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{sp.name}</span>
                    <span className="text-[10px] font-mono px-2 py-0.5 border" style={{ borderColor: sp.status === 'ACTIVE' ? 'var(--action-primary)' : 'var(--border-hairline)', color: sp.status === 'ACTIVE' ? 'var(--action-primary)' : 'var(--text-muted)', borderRadius: 'var(--badge-radius)' }}>
                      {sp.status}
                    </span>
                  </div>
                  <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>{sp.goal}</p>
                  <div className="text-[10px] font-mono" style={{ color: 'var(--text-faint)' }}>{sp.startDate} &rarr; {sp.endDate}</div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB: TASKS */}
      {tab === 'tasks' && (
        <section className="glass-panel overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b" style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-muted)' }}>
              <tr>
                <th className="py-2 px-3">Key</th>
                <th className="py-2 px-3">Task</th>
                <th className="py-2 px-3">Priority</th>
                <th className="py-2 px-3">Assignee</th>
                <th className="py-2 px-3">Due</th>
                <th className="py-2 px-3">Hours</th>
                <th className="py-2 px-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y tabular-data" style={{ borderColor: 'var(--border-hairline)' }}>
              {projectTasks.map((t) => {
                const assignee = state.users.find((u) => u.id === t.assigneeId);
                return (
                  <tr key={t.id} className="hover:bg-white/[0.02]">
                    <td className="py-2 px-3 font-mono font-semibold" style={{ color: 'var(--action-primary)' }}>{t.key}</td>
                    <td className="py-2 px-3">
                      <button type="button" onClick={() => onOpenTask(t.id)} className="text-left font-medium hover:underline">
                        {t.title}
                      </button>
                      <div className="text-[10px]" style={{ color: 'var(--text-faint)' }}>
                        {t.subtasks.filter((s) => s.done).length}/{t.subtasks.length} subtasks
                        {t.dependsOn.length > 0 ? ` · Blocked by ${t.dependsOn.join(', ')}` : ''}
                      </div>
                    </td>
                    <td className="py-2 px-3"><span className={`px-1.5 py-0.5 text-[10px] border ${PRIORITY_STYLE[t.priority]}`} style={{ borderRadius: 'var(--badge-radius)' }}>{t.priority}</span></td>
                    <td className="py-2 px-3 whitespace-nowrap">{assignee?.name || 'Unassigned'}</td>
                    <td className="py-2 px-3 font-mono whitespace-nowrap">{t.dueDate}</td>
                    <td className="py-2 px-3 font-mono whitespace-nowrap">{t.loggedHours}/{t.estimateHours}h</td>
                    <td className="py-2 px-3">
                      <select
                        value={t.status}
                        onChange={(e) => onApplyResult(onMoveTask(t.id, e.target.value as TrialTask['status']))}
                        className="border px-1.5 py-0.5 text-[11px] font-mono"
                        style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--badge-radius)' }}
                      >
                        {STATUS_COLS.map((st) => <option key={st} value={st}>{st}</option>)}
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      {/* TAB: TEAM */}
      {tab === 'team' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {teamMembers.map((u) => {
            const pct = u.weeklyCapacityHours ? Math.round((u.allocatedHours / u.weeklyCapacityHours) * 100) : 0;
            return (
              <div key={u.id} className="glass-panel p-3.5 space-y-2 text-xs">
                <div className="flex items-center gap-2.5">
                  <AvatarChip name={u.name} size="sm" />
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{u.name} {u.id === project.managerId ? '(Lead)' : ''}</div>
                    <div className="text-[10px] font-mono truncate" style={{ color: 'var(--text-faint)' }}>{u.email}</div>
                  </div>
                </div>
                <div className="flex justify-between text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  <span>{u.designation}</span>
                  <span className="tabular-data">{u.allocatedHours}/{u.weeklyCapacityHours}h ({pct}%)</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TAB: TIME LOGS */}
      {tab === 'timelogs' && (
        <section className="glass-panel p-4 space-y-2.5">
          <div className="flex justify-between text-xs">
            <h3 className="font-semibold uppercase tracking-wider">Time Logs</h3>
            <span className="font-mono tabular-data" style={{ color: 'var(--text-muted)' }}>Total: {totalLogged}h logged</span>
          </div>
          {projectTimeLogs.length === 0 ? (
            <p className="text-xs" style={{ color: 'var(--text-faint)' }}>No time entries yet. Open any task to log hours.</p>
          ) : (
            <div className="space-y-1.5">
              {projectTimeLogs.map((l) => {
                const t = projectTasks.find((tk) => tk.id === l.taskId);
                const u = state.users.find((us) => us.id === l.userId);
                return (
                  <div key={l.id} className="p-2.5 border flex flex-wrap justify-between gap-2 text-xs" style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
                    <span><span className="font-mono" style={{ color: 'var(--action-primary)' }}>{t?.key}</span> {l.note} — <span style={{ color: 'var(--text-muted)' }}>{u?.name}</span></span>
                    <span className="font-mono tabular-data">{l.hours}h · {l.loggedAt}</span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB: FILES */}
      {tab === 'files' && (
        <section className="glass-panel p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider">Project Files (Mock Metadata)</h3>
            <button type="button" onClick={onMockUpload} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border" style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
              <Paperclip size={12} /> Mock Upload
            </button>
          </div>
          {projectFiles.length === 0 ? (
            <p className="text-xs" style={{ color: 'var(--text-faint)' }}>No attachments yet.</p>
          ) : (
            <div className="space-y-1.5">
              {projectFiles.map((f) => (
                <div key={f.id} className="p-2.5 border flex justify-between text-xs" style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
                  <span className="font-medium truncate">{f.name}</span>
                  <span className="font-mono text-[10px] shrink-0" style={{ color: 'var(--text-faint)' }}>{Math.round(f.sizeBytes / 1024)} KB · mock</span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB: COMMENTS */}
      {tab === 'comments' && (
        <section className="glass-panel p-4 space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider">Project Discussion</h3>
          <div className="space-y-2">
            {projectComments.length === 0 && <p className="text-xs" style={{ color: 'var(--text-faint)' }}>No comments yet.</p>}
            {projectComments.map((c) => {
              const author = state.users.find((u) => u.id === c.authorId);
              const t = projectTasks.find((tk) => tk.id === c.taskId);
              return (
                <div key={c.id} className="p-2.5 border text-xs space-y-0.5" style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
                  <div className="text-[11px]"><span className="font-semibold" style={{ color: 'var(--action-primary)' }}>{author?.name}</span> on <span className="font-mono">{t?.key}</span></div>
                  <p style={{ color: 'var(--text-secondary)' }}>{c.body}</p>
                </div>
              );
            })}
          </div>
          {projectTasks[0] && (
            <div className="flex gap-2 pt-2 border-t" style={{ borderColor: 'var(--border-hairline)' }}>
              <input value={commentBody} onChange={(e) => setCommentBody(e.target.value)} placeholder={`Post comment on ${projectTasks[0].key} (supports @mentions)`} className="flex-1 border px-2.5 py-1.5 text-xs" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }} />
              <button
                type="button"
                onClick={() => {
                  if (onApplyResult(onAddComment(projectTasks[0].id, commentBody))) setCommentBody('');
                }}
                className="px-3 py-1.5 text-xs font-semibold"
                style={{ background: 'var(--action-primary)', color: 'var(--action-primary-fg)', borderRadius: 'var(--card-radius)' }}
              >
                Post
              </button>
            </div>
          )}
        </section>
      )}

      {/* TAB: HISTORY */}
      {tab === 'history' && (
        <section className="glass-panel p-4 space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider">Audit History</h3>
          {projectAudit.length === 0 ? (
            <p className="text-xs" style={{ color: 'var(--text-faint)' }}>No project-specific audit events recorded yet.</p>
          ) : (
            <div className="space-y-1.5 font-mono text-[11px]">
              {projectAudit.map((a) => (
                <div key={a.id} className="p-2 border flex flex-wrap justify-between gap-2" style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
                  <span><span style={{ color: 'var(--action-primary)' }}>#{a.seq} {a.actorRole}</span> · {a.action} · {a.target}</span>
                  <span style={{ color: 'var(--status-success)' }}>{a.hash.slice(0, 10)}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
