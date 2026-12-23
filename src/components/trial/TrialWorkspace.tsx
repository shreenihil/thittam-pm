'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  FolderKanban,
  CheckSquare,
  Users,
  BookOpen,
  Zap,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Paperclip,
  MessageSquare,
  Lock,
  Plus,
} from 'lucide-react';
import { TrialSandboxAdapter } from '@/lib/trial/TrialSandboxAdapter';
import { TrialBanner } from './TrialBanner';
import { TrialChecklist } from './TrialChecklist';
import { TrialProjectDetail } from './TrialProjectDetail';
import { AvatarChip } from '@/components/ui/AvatarChip';
import type { SandboxResult, TrialProject, TrialRoleKey, TrialState, TrialTask } from '@/lib/trial/trialTypes';

type TabKey = 'dashboard' | 'projects' | 'tasks' | 'users' | 'wiki' | 'automations' | 'admin';

const STATUS_COLS: TrialTask['status'][] = ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'];
const PRIORITY_BADGE: Record<TrialTask['priority'], string> = {
  URGENT: 'bg-red-500/20 text-red-300 border-red-500/30',
  HIGH: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
  MEDIUM: 'bg-sky-500/20 text-sky-300 border-sky-500/30',
  LOW: 'bg-gray-500/20 text-gray-300 border-gray-500/30',
};

export const TrialWorkspace: React.FC<{ initialRole: TrialRoleKey }> = ({ initialRole }) => {
  const router = useRouter();
  const adapterRef = useRef<TrialSandboxAdapter | null>(null);
  const [state, setState] = useState<TrialState | null>(null);
  const [tab, setTab] = useState<TabKey>('dashboard');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [taskFilter, setTaskFilter] = useState<'ALL' | 'OVERDUE' | 'TODAY' | 'MINE'>('ALL');
  const [toast, setToast] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  // Small controlled form states
  const [newProjName, setNewProjName] = useState('');
  const [newProjKey, setNewProjKey] = useState('');
  const [newProjBudget, setNewProjBudget] = useState('50000');
  const [newProjVis, setNewProjVis] = useState<TrialProject['visibility']>('PUBLIC');
  const [commentText, setCommentText] = useState('');
  const [timeHours, setTimeHours] = useState('1.5');
  const [timeNote, setTimeNote] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<TrialRoleKey>('MEMBER');
  const [allowlistDraft, setAllowlistDraft] = useState('');

  const showToast = (kind: 'ok' | 'error', text: string) => {
    setToast({ kind, text });
    window.setTimeout(() => setToast((curr) => (curr?.text === text ? null : curr)), 4000);
  };

  const applyResult = (res: SandboxResult) => {
    if (!res.ok) {
      showToast('error', res.error || `Error ${res.status}`);
      return false;
    }
    if (res.toast) showToast('ok', res.toast);
    if (adapterRef.current) setState({ ...adapterRef.current.getState() });
    return true;
  };

  useEffect(() => {
    const adapter = new TrialSandboxAdapter(initialRole);
    adapterRef.current = adapter;
    const loaded = adapter.getState();
    setState({ ...loaded });
    setAllowlistDraft(loaded.settings.allowlistDomains.join(', '));
    setSelectedTaskId(loaded.tasks[0]?.id ?? null);

    // Explicitly wipe ephemeral trial state when tab closes
    const handleUnload = () => adapter.clear();
    window.addEventListener('beforeunload', handleUnload);
    return () => window.removeEventListener('beforeunload', handleUnload);
  }, [initialRole]);

  const visibleProjects = useMemo(() => (state && adapterRef.current ? adapterRef.current.getVisibleProjects() : []), [state]);
  const visibleTasks = useMemo(() => (state && adapterRef.current ? adapterRef.current.getVisibleTasks() : []), [state]);

  const today = '2026-12-21';
  const filteredTasks = useMemo(() => {
    if (!state) return [];
    return visibleTasks.filter((t) => {
      if (taskFilter === 'OVERDUE') return t.dueDate < today && t.status !== 'DONE';
      if (taskFilter === 'TODAY') return t.dueDate === today;
      if (taskFilter === 'MINE') return t.assigneeId === state.activeUserId;
      return true;
    });
  }, [visibleTasks, taskFilter, state]);

  if (!state || !adapterRef.current) {
    return (
      <div className="min-h-screen bg-[#0b0c0e] flex items-center justify-center text-xs text-gray-400">
        Initializing isolated trial sandbox...
      </div>
    );
  }

  const adapter = adapterRef.current;
  const activeUser = adapter.getActiveUser();
  const isViewer = state.activeRole === 'VIEWER';
  const isAdmin = state.activeRole === 'ADMIN';
  const selectedProject = selectedProjectId ? visibleProjects.find((p) => p.id === selectedProjectId) ?? null : null;
  const selectedTask = state.tasks.find((t) => t.id === selectedTaskId) ?? null;
  const taskComments = selectedTask ? state.comments.filter((c) => c.taskId === selectedTask.id) : [];
  const auditCheck = adapter.verifyAuditChain();

  const handleSwitchRole = (role: TrialRoleKey) => {
    const next = adapter.switchRole(role);
    setState({ ...next });
    showToast('ok', `Switched to ${role}. RBAC re-evaluated immediately.`);
  };

  const handleReset = () => {
    const next = adapter.resetData();
    setState({ ...next });
    setAllowlistDraft(next.settings.allowlistDomains.join(', '));
    showToast('ok', 'Sample data restored to deterministic initial seed.');
  };

  const handleExit = () => {
    adapter.clear();
    router.push('/login');
  };

  const handleMockUpload = async (projectId: string) => {
    try {
      const key = `mock-${Date.now()}.txt`;
      await adapter.storeFile(key, new TextEncoder().encode('synthetic sandbox attachment'), 'text/plain', {
        projectId,
        fileName: `sandbox-note-${new Date().toISOString().slice(11, 19).replace(/:/g, '')}.txt`,
        actorId: activeUser.id,
      });
      setState({ ...adapter.getState() });
      showToast('ok', 'Mock file metadata saved (no real upload).');
    } catch (err: any) {
      showToast('error', err?.message || '403 Forbidden');
    }
  };

  const overdueCount = visibleTasks.filter((t) => t.dueDate < today && t.status !== 'DONE').length;
  const doneCount = visibleTasks.filter((t) => t.status === 'DONE').length;
  const totalBudget = visibleProjects.reduce((sum, p) => sum + p.budgetUsd, 0);
  const totalSpent = visibleProjects.reduce((sum, p) => sum + p.spentUsd, 0);

  const tabs: Array<{ key: TabKey; label: string; icon: React.ReactNode }> = [
    { key: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard size={14} /> },
    { key: 'projects', label: 'Projects', icon: <FolderKanban size={14} /> },
    { key: 'tasks', label: 'Tasks & Kanban', icon: <CheckSquare size={14} /> },
    { key: 'users', label: 'Users & Capacity', icon: <Users size={14} /> },
    { key: 'wiki', label: 'Wiki', icon: <BookOpen size={14} /> },
    { key: 'automations', label: 'Automations', icon: <Zap size={14} /> },
    { key: 'admin', label: 'Audit & Settings', icon: <ShieldCheck size={14} /> },
  ];

  return (
    <div className="min-h-screen bg-[#0b0c0e] text-[#f4f5f8] flex flex-col">
      <TrialBanner activeRole={state.activeRole} onSwitchRole={handleSwitchRole} onReset={handleReset} onExit={handleExit} />

      {/* Toast */}
      {toast && (
        <div
          role="status"
          className={`fixed top-16 right-4 z-50 px-4 py-2.5 rounded-xl border text-xs font-semibold shadow-card-elevated flex items-center gap-2 ${
            toast.kind === 'error'
              ? 'bg-red-950/90 border-red-500/40 text-red-200'
              : 'bg-emerald-950/90 border-emerald-500/40 text-emerald-200'
          }`}
        >
          {toast.kind === 'error' ? <AlertTriangle size={14} /> : <CheckCircle2 size={14} />}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Sub-navigation */}
      <nav className="border-b border-white/10 bg-[#0e1014]/80 px-4 overflow-x-auto">
        <div className="max-w-7xl mx-auto flex items-center gap-1 py-2">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => {
                setTab(t.key);
                if (t.key === 'projects') setSelectedProjectId(null);
              }}
              className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                tab === t.key
                  ? 'bg-accent/20 text-indigo-200 border border-accent/40'
                  : 'text-gray-400 hover:text-white hover:bg-white/5 border border-transparent'
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>
      </nav>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-6 space-y-6 pb-24">
        {/* Identity row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-extrabold text-white">{state.workspaceName}</h1>
            <p className="text-xs text-gray-400">
              Viewing as <span className="text-indigo-300 font-semibold">{activeUser.name}</span> ({activeUser.email}) · {activeUser.designation}
            </p>
          </div>
          {isViewer && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/5 border border-white/10 text-[11px] text-gray-300">
              <Lock size={12} /> Read-only Guest Mode
            </span>
          )}
        </div>

        {/* DASHBOARD */}
        {tab === 'dashboard' && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {[
                { label: 'Visible Projects', value: visibleProjects.length, sub: `${state.projects.filter((p) => p.status === 'ARCHIVED').length} archived in org` },
                { label: 'Visible Tasks', value: visibleTasks.length, sub: `${doneCount} completed` },
                { label: 'Overdue Tasks', value: overdueCount, sub: `Reference date ${today}` },
                { label: 'Budget Utilization', value: `${totalBudget ? Math.round((totalSpent / totalBudget) * 100) : 0}%`, sub: `$${totalSpent.toLocaleString()} / $${totalBudget.toLocaleString()}` },
              ].map((card) => (
                <div key={card.label} className="glass-panel rounded-xl p-4 border border-white/10">
                  <div className="text-[11px] text-gray-400">{card.label}</div>
                  <div className="text-2xl font-extrabold text-white mt-1">{card.value}</div>
                  <div className="text-[10px] text-gray-500 mt-0.5">{card.sub}</div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="glass-panel rounded-xl p-4 border border-white/10 space-y-3">
                <h2 className="text-xs font-bold text-white uppercase tracking-wider">Departments & Budgets</h2>
                {state.departments.map((d) => {
                  const pct = Math.min(100, Math.round((d.spentUsd / d.budgetUsd) * 100));
                  return (
                    <div key={d.id} className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-gray-200 font-semibold">{d.name} ({d.code})</span>
                        <span className="text-gray-400 font-mono">${d.spentUsd.toLocaleString()} / ${d.budgetUsd.toLocaleString()}</span>
                      </div>
                      <div className="h-2 rounded-full bg-white/5 overflow-hidden">
                        <div className="h-full bg-accent" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="glass-panel rounded-xl p-4 border border-white/10 space-y-2.5">
                <h2 className="text-xs font-bold text-white uppercase tracking-wider">Active Projects (Click to open itinerary)</h2>
                {visibleProjects.slice(0, 4).map((p) => {
                  const pt = state.tasks.filter((t) => t.projectId === p.id);
                  const pd = pt.filter((t) => t.status === 'DONE').length;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => { setSelectedProjectId(p.id); setTab('projects'); }}
                      className="w-full text-left text-[11px] p-2.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.06] border border-white/5 hover:border-accent flex justify-between gap-2 transition-colors"
                    >
                      <span className="text-gray-100 font-semibold"><span className="font-mono text-accent mr-1.5">{p.key}</span>{p.name}</span>
                      <span className="text-[10px] font-mono text-gray-400 shrink-0 tabular-data">{pd}/{pt.length} tasks · {p.milestones.length} ms</span>
                    </button>
                  );
                })}
                <h2 className="text-xs font-bold text-white uppercase tracking-wider pt-2">Recent Notifications</h2>
                {state.notifications.map((n) => (
                  <div key={n.id} className="text-[11px] p-2.5 rounded-lg bg-white/[0.03] border border-white/5 flex justify-between gap-2">
                    <span className={n.read ? 'text-gray-400' : 'text-gray-100 font-semibold'}>{n.message}</span>
                    <span className="text-[10px] font-mono text-gray-500 shrink-0">{n.type}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* PROJECTS */}
        {tab === 'projects' && selectedProject && (
          <TrialProjectDetail
            project={selectedProject}
            state={state}
            onBack={() => setSelectedProjectId(null)}
            onStatusChange={(status) => adapter.updateProjectStatus(selectedProject.id, status)}
            onToggleMilestone={(msId) => adapter.toggleMilestone(selectedProject.id, msId)}
            onAddMilestone={(title, dueDate) => adapter.addMilestone(selectedProject.id, title, dueDate)}
            onMoveTask={(taskId, st) => adapter.moveTaskStatus(taskId, st)}
            onOpenTask={(taskId) => { setSelectedTaskId(taskId); setTab('tasks'); }}
            onMockUpload={() => void handleMockUpload(selectedProject.id)}
            onAddComment={(taskId, body) => adapter.addComment(taskId, body)}
            onApplyResult={applyResult}
          />
        )}

        {tab === 'projects' && !selectedProject && (
          <div className="space-y-4">
            <div className="glass-panel rounded-xl p-4 border border-white/10 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold text-white uppercase tracking-wider">Create Project (RBAC Enforced)</h2>
                {!['ADMIN', 'HOD', 'PM'].includes(state.activeRole) && (
                  <span className="text-[10px] text-amber-300">Will return 403 for {state.activeRole}</span>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                <input value={newProjName} onChange={(e) => setNewProjName(e.target.value)} placeholder="Project name" className="sm:col-span-2 bg-[#0c0d10] border border-white/10 rounded-lg px-3 py-2 text-xs" />
                <input value={newProjKey} onChange={(e) => setNewProjKey(e.target.value)} placeholder="KEY (e.g. OPS)" className="bg-[#0c0d10] border border-white/10 rounded-lg px-3 py-2 text-xs font-mono" />
                <input value={newProjBudget} onChange={(e) => setNewProjBudget(e.target.value)} type="number" placeholder="Budget" className="bg-[#0c0d10] border border-white/10 rounded-lg px-3 py-2 text-xs" />
                <button
                  type="button"
                  onClick={() => {
                    const ok = applyResult(
                      adapter.createProject({ name: newProjName || 'Sandbox Initiative', key: newProjKey || 'SBX', departmentId: activeUser.departmentId, budgetUsd: Number(newProjBudget), visibility: newProjVis })
                    );
                    if (ok) { setNewProjName(''); setNewProjKey(''); }
                  }}
                  className="inline-flex items-center justify-center gap-1.5 bg-accent hover:bg-accent-hover text-white text-xs font-bold rounded-lg px-3 py-2"
                >
                  <Plus size={13} /> Create
                </button>
              </div>
              <select value={newProjVis} onChange={(e) => setNewProjVis(e.target.value as TrialProject['visibility'])} className="bg-[#0c0d10] border border-white/10 rounded-lg px-2.5 py-1 text-[11px] text-gray-300">
                <option value="PUBLIC">Visibility: PUBLIC</option>
                <option value="DEPARTMENT">Visibility: DEPARTMENT</option>
                <option value="PRIVATE">Visibility: PRIVATE</option>
              </select>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {visibleProjects.map((p) => {
                const pFiles = state.files.filter((f) => f.projectId === p.id);
                const pTasks = state.tasks.filter((t) => t.projectId === p.id);
                const pDone = pTasks.filter((t) => t.status === 'DONE').length;
                const pPct = pTasks.length > 0 ? Math.round((pDone / pTasks.length) * 100) : p.progress;
                return (
                  <div
                    key={p.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedProjectId(p.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedProjectId(p.id);
                      }
                    }}
                    className="glass-panel rounded-xl p-4 border border-white/10 hover:border-accent cursor-pointer transition-colors space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[10px] font-mono text-indigo-300">{p.key} · {p.visibility}</span>
                        <h3 className="text-sm font-bold text-white">{p.name}</h3>
                        <p className="text-[11px] text-gray-400">{p.description}</p>
                      </div>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/5 border border-white/10 font-mono text-gray-200 shrink-0">{p.status}</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/5 overflow-hidden">
                      <div className="h-full bg-accent" style={{ width: `${pPct}%` }} />
                    </div>
                    <div className="flex flex-wrap gap-2 text-[10px] text-gray-400 tabular-data">
                      <span>{pPct}% ({pDone}/{pTasks.length} tasks)</span>
                      <span>· WIP: {p.wipLimit}</span>
                      <span>· Budget: ${p.spentUsd.toLocaleString()}/${p.budgetUsd.toLocaleString()}</span>
                      <span>· Sprints: {p.sprints.length}</span>
                      <span>· Milestones: {p.milestones.length}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 pt-1" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => setSelectedProjectId(p.id)}
                        className="text-[10px] px-2.5 py-1 rounded bg-accent/15 border border-accent/40 text-accent font-semibold"
                      >
                        View details & itinerary &rarr;
                      </button>
                      {p.status === 'PENDING_APPROVAL' && (
                        <button type="button" onClick={() => applyResult(adapter.approveProject(p.id, 'ACTIVE'))} className="text-[10px] px-2.5 py-1 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-200 font-semibold">
                          Approve Project
                        </button>
                      )}
                      <button type="button" onClick={() => handleMockUpload(p.id)} className="inline-flex items-center gap-1 text-[10px] px-2.5 py-1 rounded bg-white/5 hover:bg-white/10 border border-white/10 text-gray-200">
                        <Paperclip size={11} /> Mock Upload ({pFiles.length})
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TASKS & KANBAN */}
        {tab === 'tasks' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              {(['ALL', 'OVERDUE', 'TODAY', 'MINE'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setTaskFilter(f)}
                  className={`px-3 py-1 rounded-lg text-[11px] font-semibold border ${
                    taskFilter === f ? 'bg-accent/20 border-accent/40 text-indigo-200' : 'bg-white/5 border-white/10 text-gray-400'
                  }`}
                >
                  {f}
                </button>
              ))}
              <span className="text-[11px] text-gray-500 ml-auto">{filteredTasks.length} tasks</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              {STATUS_COLS.map((col) => {
                const colTasks = filteredTasks.filter((t) => t.status === col);
                return (
                  <div key={col} className="glass-panel rounded-xl p-3 border border-white/10 space-y-2 min-h-[240px]">
                    <div className="flex items-center justify-between text-[11px] font-bold text-gray-300">
                      <span>{col.replace('_', ' ')}</span>
                      <span className="text-[10px] font-mono bg-white/5 px-1.5 py-0.5 rounded">{colTasks.length}</span>
                    </div>
                    <div className="space-y-2">
                      {colTasks.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setSelectedTaskId(t.id)}
                          className={`w-full text-left p-2.5 rounded-lg border transition-colors ${
                            selectedTaskId === t.id ? 'bg-[#1a1e2e] border-accent/60' : 'bg-[#0e1014] border-white/5 hover:border-white/20'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[10px] font-mono text-indigo-300">{t.key}</span>
                            <span className={`text-[9px] px-1.5 py-0.5 rounded border ${PRIORITY_BADGE[t.priority]}`}>{t.priority}</span>
                          </div>
                          <div className="text-[11px] text-gray-100 font-medium mt-1">{t.title}</div>
                          <div className="flex items-center justify-between text-[10px] text-gray-500 mt-1.5">
                            <span className={t.dueDate < today && t.status !== 'DONE' ? 'text-red-400' : ''}>{t.dueDate}</span>
                            <span>{t.loggedHours}/{t.estimateHours}h</span>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            {selectedTask && (
              <div className="glass-panel rounded-xl p-4 border border-white/10 grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-white">{selectedTask.key}: {selectedTask.title}</h3>
                    <span className="text-[10px] font-mono text-gray-400">{selectedTask.customFields.component} · {selectedTask.customFields.storyPoints} pts</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {STATUS_COLS.map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => applyResult(adapter.moveTaskStatus(selectedTask.id, st))}
                        className={`text-[10px] px-2.5 py-1 rounded border ${selectedTask.status === st ? 'bg-accent border-accent text-white' : 'bg-white/5 border-white/10 text-gray-300'}`}
                      >
                        {st.replace('_', ' ')}
                      </button>
                    ))}
                  </div>
                  {selectedTask.dependsOn.length > 0 && (
                    <div className="text-[11px] text-amber-300">Gantt Dependency: blocked by {selectedTask.dependsOn.join(', ')}</div>
                  )}
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold text-gray-300">Subtasks</div>
                    {selectedTask.subtasks.map((s) => (
                      <button key={s.id} type="button" onClick={() => applyResult(adapter.toggleSubtask(selectedTask.id, s.id))} className="flex items-center gap-2 text-[11px] text-gray-200">
                        <input type="checkbox" readOnly checked={s.done} className="accent-accent" />
                        <span className={s.done ? 'line-through text-gray-500' : ''}>{s.title}</span>
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-2 items-center pt-1">
                    <Clock size={13} className="text-gray-400" />
                    <input value={timeHours} onChange={(e) => setTimeHours(e.target.value)} type="number" step="0.5" className="w-20 bg-[#0c0d10] border border-white/10 rounded px-2 py-1 text-xs" />
                    <input value={timeNote} onChange={(e) => setTimeNote(e.target.value)} placeholder="Time log note" className="flex-1 bg-[#0c0d10] border border-white/10 rounded px-2 py-1 text-xs" />
                    <button type="button" onClick={() => { if (applyResult(adapter.logTime(selectedTask.id, Number(timeHours), timeNote))) setTimeNote(''); }} className="px-2.5 py-1 rounded bg-white/10 text-[11px] font-semibold">
                      Log Time
                    </button>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-gray-300"><MessageSquare size={13} /> Comments & @mentions</div>
                  <div className="space-y-2 max-h-40 overflow-y-auto">
                    {taskComments.length === 0 && <div className="text-[11px] text-gray-500">No comments yet. Try mentioning @rohan.dev</div>}
                    {taskComments.map((c) => {
                      const author = state.users.find((u) => u.id === c.authorId);
                      return (
                        <div key={c.id} className="p-2 rounded-lg bg-white/[0.03] border border-white/5 text-[11px]">
                          <span className="font-semibold text-indigo-300">{author?.name || 'User'}: </span>
                          <span className="text-gray-200">{c.body}</span>
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex gap-2">
                    <input value={commentText} onChange={(e) => setCommentText(e.target.value)} placeholder="Write comment (e.g. @rohan.dev check this)" className="flex-1 bg-[#0c0d10] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs" />
                    <button type="button" onClick={() => { if (applyResult(adapter.addComment(selectedTask.id, commentText))) setCommentText(''); }} className="px-3 py-1.5 rounded-lg bg-accent text-white text-xs font-semibold">
                      Post
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* USERS & CAPACITY */}
        {tab === 'users' && (
          <div className="space-y-4">
            <div className="glass-panel rounded-xl p-4 border border-white/10 space-y-2.5">
              <h2 className="text-xs font-bold text-white uppercase tracking-wider">Invite Demo User (Admin / HR only)</h2>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                <input value={inviteName} onChange={(e) => setInviteName(e.target.value)} placeholder="Full name" className="bg-[#0c0d10] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs" />
                <input value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} placeholder="name@example-demo.local" className="bg-[#0c0d10] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs font-mono" />
                <select value={inviteRole} onChange={(e) => setInviteRole(e.target.value as TrialRoleKey)} className="bg-[#0c0d10] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs">
                  <option value="MEMBER">MEMBER</option>
                  <option value="PM">PM</option>
                  <option value="HOD">HOD</option>
                  <option value="VIEWER">VIEWER</option>
                </select>
                <button type="button" onClick={() => { if (applyResult(adapter.inviteUser(inviteName, inviteEmail, inviteRole, 'dept-eng'))) { setInviteName(''); setInviteEmail(''); } }} className="bg-accent text-white text-xs font-bold rounded-lg px-3 py-1.5">
                  Send Mock Invite
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {state.users.map((u) => {
                const pct = u.weeklyCapacityHours ? Math.round((u.allocatedHours / u.weeklyCapacityHours) * 100) : 0;
                const barColor = pct > 100 ? 'bg-red-500' : pct > 85 ? 'bg-amber-400' : 'bg-emerald-400';
                return (
                  <div key={u.id} className="glass-panel rounded-xl p-3.5 border border-white/10 space-y-2">
                    <div className="flex items-center gap-2.5">
                      <AvatarChip name={u.name} size="sm" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">{u.name}</div>
                        <div className="text-[10px] font-mono text-gray-500 truncate">{u.email}</div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-indigo-300 font-semibold">{u.role}</span>
                      <span className="px-1.5 py-0.5 rounded bg-white/5 text-gray-300">{u.onboardingStatus}</span>
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[10px] text-gray-400">
                        <span>Capacity</span>
                        <span>{u.allocatedHours}/{u.weeklyCapacityHours}h ({pct}%)</span>
                      </div>
                      <div className="h-1.5 bg-white/5 rounded-full overflow-hidden">
                        <div className={`h-full ${barColor}`} style={{ width: `${Math.min(100, pct)}%` }} />
                      </div>
                    </div>
                    {u.onboardingStatus !== 'COMPLETED' && (
                      <button type="button" onClick={() => applyResult(adapter.advanceOnboarding(u.id))} className="text-[10px] text-emerald-300 hover:underline">
                        Advance Onboarding →
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* WIKI */}
        {tab === 'wiki' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {state.wikiPages.map((w) => (
              <div key={w.id} className="glass-panel rounded-xl p-4 border border-white/10 space-y-2">
                <div className="flex justify-between items-start">
                  <h3 className="text-sm font-bold text-white">{w.title}</h3>
                  <span className="text-[10px] font-mono text-gray-500">{w.updatedAt}</span>
                </div>
                <p className="text-xs text-gray-300 whitespace-pre-line">{w.content}</p>
              </div>
            ))}
          </div>
        )}

        {/* AUTOMATIONS */}
        {tab === 'automations' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-2.5">
              {state.automations.map((a) => (
                <div key={a.id} className="glass-panel rounded-xl p-4 border border-white/10 space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="text-xs font-bold text-white">{a.name}</span>
                    <span className={`text-[10px] px-2 py-0.5 rounded font-mono ${a.enabled ? 'bg-emerald-500/20 text-emerald-300' : 'bg-gray-500/20 text-gray-400'}`}>
                      {a.enabled ? 'ON' : 'OFF'}
                    </span>
                  </div>
                  <div className="text-[10px] font-mono text-gray-400">IF {a.trigger} → {a.action}</div>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => applyResult(adapter.toggleAutomation(a.id))} className="text-[10px] px-2.5 py-1 rounded bg-white/5 border border-white/10">Toggle</button>
                    <button type="button" onClick={() => applyResult(adapter.triggerMockAutomation(a.id))} className="text-[10px] px-2.5 py-1 rounded bg-accent/20 border border-accent/40 text-indigo-200">
                      Run Mock ({a.mockRuns})
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <div className="glass-panel rounded-xl p-4 border border-white/10 space-y-2">
              <h2 className="text-xs font-bold text-white uppercase tracking-wider">Blocked Side-Effect Log (No Outbound Calls)</h2>
              <div className="space-y-1.5 max-h-80 overflow-y-auto">
                {state.sideEffectLogs.map((l) => (
                  <div key={l.id} className="text-[11px] p-2 rounded bg-white/[0.03] border border-white/5">
                    <span className="font-mono text-amber-300 mr-2">[{l.kind}]</span>
                    <span className="text-gray-200">{l.summary}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ADMIN AUDIT & SETTINGS */}
        {tab === 'admin' && (
          <div className="space-y-4">
            <div className="glass-panel rounded-xl p-4 border border-white/10 space-y-2.5">
              <h2 className="text-xs font-bold text-white uppercase tracking-wider">Workspace Allowlist Settings (Admin only)</h2>
              <div className="flex gap-2">
                <input value={allowlistDraft} onChange={(e) => setAllowlistDraft(e.target.value)} className="flex-1 bg-[#0c0d10] border border-white/10 rounded-lg px-3 py-1.5 text-xs font-mono" />
                <button type="button" onClick={() => applyResult(adapter.updateAllowlist(allowlistDraft.split(',')))} className="px-3 py-1.5 rounded-lg bg-accent text-white text-xs font-bold">
                  Save Allowlist
                </button>
              </div>
            </div>

            {isAdmin ? (
              <div className="glass-panel rounded-xl p-4 border border-white/10 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-bold text-white uppercase tracking-wider">Hash-Chained Audit Logs</h2>
                  <span className={`text-[10px] px-2 py-0.5 rounded font-mono ${auditCheck.intact ? 'bg-emerald-500/20 text-emerald-300' : 'bg-red-500/20 text-red-300'}`}>
                    {auditCheck.intact ? `CHAIN INTACT (${auditCheck.count})` : `BROKEN AT #${auditCheck.brokenAt}`}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[11px]">
                    <thead className="text-gray-500 border-b border-white/10">
                      <tr>
                        <th className="py-1.5 pr-3">#</th>
                        <th className="py-1.5 pr-3">Actor</th>
                        <th className="py-1.5 pr-3">Action</th>
                        <th className="py-1.5 pr-3">Target</th>
                        <th className="py-1.5">Hash</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5 font-mono">
                      {state.auditLogs.slice().reverse().map((a) => (
                        <tr key={a.id}>
                          <td className="py-1.5 pr-3 text-gray-500">{a.seq}</td>
                          <td className="py-1.5 pr-3 text-indigo-300">{a.actorRole}</td>
                          <td className="py-1.5 pr-3 text-gray-200">{a.action}</td>
                          <td className="py-1.5 pr-3 text-gray-400">{a.target}</td>
                          <td className="py-1.5 text-emerald-400">{a.hash}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="glass-panel rounded-xl p-6 border border-red-500/30 bg-red-500/5 text-center space-y-1">
                <Lock size={20} className="mx-auto text-red-300" />
                <div className="text-xs font-bold text-red-200">403 Forbidden — Audit Logs Restricted to Super Admin</div>
                <div className="text-[11px] text-gray-400">Switch role to Super Admin in the top banner to inspect hash-chained logs.</div>
              </div>
            )}
          </div>
        )}
      </main>

      <TrialChecklist
        role={state.activeRole}
        completedIds={state.checklistProgress[state.activeRole] || []}
        onToggle={(id) => setState({ ...adapter.toggleChecklistItem(state.activeRole, id) })}
      />
    </div>
  );
};
