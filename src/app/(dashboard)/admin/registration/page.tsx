'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ShieldCheck, MailPlus, Copy, CheckCircle2, AlertCircle, Trash2 } from 'lucide-react';
import { copyTextSafely } from '@/lib/compat';

interface RegSettings {
  registrationMode: 'invite-only' | 'allowlist' | 'open';
  allowlistDomains: string[];
  allowlistEmails: string[];
  requireManualApproval: boolean;
  allowPlusAlias: boolean;
  disposableBlocklist: string[];
}

export default function AdminRegistrationPage() {
  const [settings, setSettings] = useState<RegSettings | null>(null);
  const [domainsText, setDomainsText] = useState('');
  const [emailsText, setEmailsText] = useState('');
  const [invites, setInvites] = useState<any[]>([]);
  const [pendingUsers, setPendingUsers] = useState<any[]>([]);
  const [auditChain, setAuditChain] = useState<{ intact: boolean; count: number } | null>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  const [invEmail, setInvEmail] = useState('');
  const [invRole, setInvRole] = useState('VIEWER');
  const [createdInviteUrl, setCreatedInviteUrl] = useState('');
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const notify = (kind: 'ok' | 'err', text: string) => {
    setToast({ kind, text });
    window.setTimeout(() => setToast(null), 5000);
  };

  const loadAll = useCallback(async () => {
    const [sRes, iRes, aRes] = await Promise.all([
      fetch('/api/admin/registration-settings'),
      fetch('/api/admin/invites'),
      fetch('/api/admin/approval-queue'),
    ]);
    if (sRes.ok) {
      const sd = await sRes.json();
      setSettings(sd.settings);
      setDomainsText((sd.settings?.allowlistDomains || []).join(', '));
      setEmailsText((sd.settings?.allowlistEmails || []).join(', '));
      setAuditChain(sd.auditChain);
      setAuditLogs(sd.recentAuditLogs || []);
    }
    if (iRes.ok) setInvites((await iRes.json()).invites || []);
    if (aRes.ok) setPendingUsers((await aRes.json()).pendingUsers || []);
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const saveSettings = async () => {
    if (!settings) return;
    const res = await fetch('/api/admin/registration-settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        registrationMode: settings.registrationMode,
        allowlistDomains: domainsText.split(',').map((s) => s.trim()).filter(Boolean),
        allowlistEmails: emailsText.split(',').map((s) => s.trim()).filter(Boolean),
        requireManualApproval: settings.requireManualApproval,
        allowPlusAlias: settings.allowPlusAlias,
      }),
    });
    const d = await res.json();
    if (!res.ok) return notify('err', d.error || 'Failed to save settings');
    notify('ok', 'Registration settings updated.');
    void loadAll();
  };

  const createInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatedInviteUrl('');
    const res = await fetch('/api/admin/invites', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: invEmail, role: invRole }),
    });
    const d = await res.json();
    if (!res.ok) return notify('err', d.error || 'Failed to create invite');
    setCreatedInviteUrl(d.inviteUrl || '');
    setInvEmail('');
    notify('ok', `Invite created (${d.deliveryMode}).`);
    void loadAll();
  };

  const revokeInvite = async (id: string) => {
    const res = await fetch(`/api/admin/invites?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.ok) {
      notify('ok', 'Invite revoked.');
      void loadAll();
    }
  };

  const decideUser = async (userId: string, decision: 'APPROVE' | 'REJECT') => {
    const res = await fetch('/api/admin/approval-queue', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, decision }),
    });
    if (res.ok) {
      notify('ok', `User ${decision === 'APPROVE' ? 'approved' : 'rejected'}.`);
      void loadAll();
    }
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-extrabold text-white flex items-center gap-2">
            <ShieldCheck className="text-indigo-400" size={22} /> Registration & Access Control
          </h1>
          <p className="text-xs text-gray-400">Manage invite-only, allowlist, or open signup modes, approvals, and tamper-evident audit logs.</p>
        </div>
        {auditChain && (
          <span className={`px-3 py-1 rounded-full text-[11px] font-mono border ${auditChain.intact ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300' : 'bg-red-500/15 border-red-500/30 text-red-300'}`}>
            {auditChain.intact ? `Audit Chain Intact (${auditChain.count})` : 'Audit Chain Broken!'}
          </span>
        )}
      </div>

      {toast && (
        <div role="status" className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${toast.kind === 'ok' ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200' : 'bg-red-500/10 border-red-500/30 text-red-300'}`}>
          {toast.kind === 'ok' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
          {toast.text}
        </div>
      )}

      {settings && (
        <section className="glass-panel rounded-2xl p-5 border border-white/10 space-y-4">
          <h2 className="text-xs font-bold text-white uppercase tracking-wider">Registration Mode & Allowlist</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {(['invite-only', 'allowlist', 'open'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setSettings({ ...settings, registrationMode: m })}
                className={`p-3 rounded-xl border text-left text-xs ${settings.registrationMode === m ? 'bg-[#5e6ad2]/20 border-[#5e6ad2] text-white' : 'bg-[#0c0d10] border-white/10 text-gray-400'}`}
              >
                <div className="font-bold uppercase">{m}</div>
                <div className="text-[11px] text-gray-400 mt-0.5">
                  {m === 'invite-only' ? 'Single-use invite required' : m === 'allowlist' ? 'Approved domains/emails only' : 'Public signup'}
                </div>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div>
              <label htmlFor="al-domains" className="block text-gray-300 font-semibold mb-1">Allowed Domains (comma-separated)</label>
              <input id="al-domains" value={domainsText} onChange={(e) => setDomainsText(e.target.value)} placeholder="company.com, partner.org" className="w-full bg-[#0c0d10] border border-white/10 rounded-xl px-3 py-2 font-mono" />
            </div>
            <div>
              <label htmlFor="al-emails" className="block text-gray-300 font-semibold mb-1">Allowed Exact Emails (comma-separated)</label>
              <input id="al-emails" value={emailsText} onChange={(e) => setEmailsText(e.target.value)} placeholder="vip@external.com" className="w-full bg-[#0c0d10] border border-white/10 rounded-xl px-3 py-2 font-mono" />
            </div>
          </div>

          <div className="flex flex-wrap gap-6 text-xs text-gray-300">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={settings.requireManualApproval} onChange={(e) => setSettings({ ...settings, requireManualApproval: e.target.checked })} className="accent-[#5e6ad2]" />
              Require manual approval in open mode
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={settings.allowPlusAlias} onChange={(e) => setSettings({ ...settings, allowPlusAlias: e.target.checked })} className="accent-[#5e6ad2]" />
              Allow email `+alias` addresses
            </label>
          </div>

          <button type="button" onClick={saveSettings} className="px-4 py-2 rounded-xl bg-[#5e6ad2] hover:bg-[#4e5ac0] text-white text-xs font-bold">
            Save Registration Settings
          </button>
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="glass-panel rounded-2xl p-5 border border-white/10 space-y-3">
          <h2 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5"><MailPlus size={14} /> Invite Manager (24h Single-Use)</h2>
          <form onSubmit={createInvite} className="flex flex-wrap gap-2">
            <input type="email" required value={invEmail} onChange={(e) => setInvEmail(e.target.value)} placeholder="user@company.com" className="flex-1 min-w-[180px] bg-[#0c0d10] border border-white/10 rounded-xl px-3 py-2 text-xs" />
            <select value={invRole} onChange={(e) => setInvRole(e.target.value)} className="bg-[#0c0d10] border border-white/10 rounded-xl px-2.5 py-2 text-xs">
              {['VIEWER', 'CLIENT', 'CONTRACTOR', 'INTERN', 'EMPLOYEE', 'TEAM_LEAD', 'HOD', 'HR'].map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
            <button type="submit" className="px-3.5 py-2 rounded-xl bg-[#5e6ad2] text-white text-xs font-bold">Create</button>
          </form>

          {createdInviteUrl && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-[11px] flex items-center justify-between gap-2">
              <span className="font-mono text-emerald-200 truncate">{createdInviteUrl}</span>
              <button type="button" onClick={async () => { const ok = await copyTextSafely(createdInviteUrl); notify(ok ? 'ok' : 'err', ok ? 'Invite URL copied.' : 'Copy blocked — select and copy manually.'); }} className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded bg-white/10 text-white">
                <Copy size={12} /> Copy
              </button>
            </div>
          )}

          <div className="space-y-1.5 max-h-60 overflow-y-auto">
            {invites.map((inv) => (
              <div key={inv.id} className="p-2.5 rounded-lg bg-white/[0.03] border border-white/5 flex items-center justify-between text-[11px]">
                <div>
                  <div className="text-gray-100 font-semibold">{inv.email} <span className="text-indigo-300 font-mono">({inv.role})</span></div>
                  <div className="text-gray-500 font-mono text-[10px]">
                    {inv.consumedAt ? 'CONSUMED' : inv.revokedAt ? 'REVOKED' : new Date(inv.expiresAt) < new Date() ? 'EXPIRED' : 'ACTIVE'}
                  </div>
                </div>
                {!inv.consumedAt && !inv.revokedAt && (
                  <button type="button" onClick={() => revokeInvite(inv.id)} aria-label="Revoke invite" className="p-1.5 rounded hover:bg-red-500/20 text-red-300">
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>

        <section className="glass-panel rounded-2xl p-5 border border-white/10 space-y-3">
          <h2 className="text-xs font-bold text-white uppercase tracking-wider">Pending Approval Queue ({pendingUsers.length})</h2>
          {pendingUsers.length === 0 ? (
            <p className="text-xs text-gray-500">No pending registrations.</p>
          ) : (
            <div className="space-y-2">
              {pendingUsers.map((u) => (
                <div key={u.id} className="p-3 rounded-xl bg-white/[0.03] border border-white/5 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-semibold text-white">{u.name}</div>
                    <div className="text-[11px] font-mono text-gray-400">{u.email} · {u.emailVerified ? 'Verified' : 'Unverified'}</div>
                  </div>
                  <div className="flex gap-1.5">
                    <button type="button" onClick={() => decideUser(u.id, 'APPROVE')} className="px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-200 text-[11px] font-semibold">Approve</button>
                    <button type="button" onClick={() => decideUser(u.id, 'REJECT')} className="px-2.5 py-1 rounded-lg bg-red-500/20 text-red-200 text-[11px] font-semibold">Reject</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="glass-panel rounded-2xl p-5 border border-white/10 space-y-2">
        <h2 className="text-xs font-bold text-white uppercase tracking-wider">Append-Only Auth Audit Log (Hash-Chained)</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[11px]">
            <thead className="text-gray-500 border-b border-white/10">
              <tr><th className="py-1.5 pr-3">#</th><th className="py-1.5 pr-3">Action</th><th className="py-1.5 pr-3">Actor</th><th className="py-1.5 pr-3">Target</th><th className="py-1.5">SHA-256 Prefix</th></tr>
            </thead>
            <tbody className="divide-y divide-white/5 font-mono">
              {auditLogs.map((l) => (
                <tr key={l.id}>
                  <td className="py-1.5 pr-3 text-gray-500">{l.seq}</td>
                  <td className="py-1.5 pr-3 text-indigo-300">{l.action}</td>
                  <td className="py-1.5 pr-3 text-gray-200">{l.actorEmail}</td>
                  <td className="py-1.5 pr-3 text-gray-400">{l.targetEmail || '—'}</td>
                  <td className="py-1.5 text-emerald-400">{String(l.hash).slice(0, 16)}…</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
