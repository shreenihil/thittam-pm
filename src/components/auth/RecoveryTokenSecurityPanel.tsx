'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  KeyRound,
  RefreshCw,
  Eye,
  Copy,
  CheckCircle2,
  AlertCircle,
  Mail,
  Activity,
  BookOpen,
} from 'lucide-react';
import { copyTextSafely } from '@/lib/compat';
import { deriveServerVerifier, generateRecoveryToken } from '@/lib/registration/recoveryToken';
import { RecoveryTokenStep } from '@/components/auth/RecoveryTokenStep';

interface RecoveryStatus {
  exists: boolean;
  createdAt: string | null;
  lastUsedAt: string | null;
  policy: 'token-only' | 'token-and-email';
}

export function RecoveryTokenSecurityPanel({ userRole, userEmail }: { userRole?: string; userEmail?: string }) {
  const [status, setStatus] = useState<RecoveryStatus | null>(null);
  const [stepUpPassword, setStepUpPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [freshTokenOnce, setFreshTokenOnce] = useState('');
  const [showStoredNotice, setShowStoredNotice] = useState(false);

  // Admin status card
  const [doctor, setDoctor] = useState<{ version: string; smtpConfigured: boolean; overall: string; checks: Array<{ id: string; label: string; status: string; detail: string; fix: string }> } | null>(null);
  const [testEmailBusy, setTestEmailBusy] = useState(false);

  const loadStatus = async () => {
    try {
      const res = await fetch('/api/auth/recovery-token');
      if (res.ok) setStatus(await res.json());
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadStatus();
  }, []);

  const handleRegenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setBusy(true);
    try {
      const newToken = generateRecoveryToken();
      const verifierHex = await deriveServerVerifier(newToken);
      const res = await fetch('/api/auth/recovery-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentPassword: stepUpPassword,
          verifierHex,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMsg({ kind: 'err', text: data.error || 'Could not regenerate Recovery Token.' });
        return;
      }
      setStepUpPassword('');
      setFreshTokenOnce(newToken);
      await loadStatus();
      setMsg({
        kind: 'ok',
        text: data.regenerated
          ? 'New Recovery Token issued. Old printed or saved copies stopped working immediately.'
          : 'Recovery Token created. Save it safely below.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleShowStored = () => {
    setShowStoredNotice(true);
    window.setTimeout(() => setShowStoredNotice(false), 30_000);
  };

  const handleRunDoctor = async () => {
    setMsg(null);
    try {
      const res = await fetch('/api/admin/doctor');
      const data = await res.json();
      if (!res.ok) {
        setMsg({ kind: 'err', text: data.error || 'Could not run health check.' });
        return;
      }
      setDoctor(data);
    } catch {
      setMsg({ kind: 'err', text: 'Health check request failed.' });
    }
  };

  const handleSendTestEmail = async () => {
    setTestEmailBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/admin/test-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: userEmail }),
      });
      const data = await res.json();
      setMsg({ kind: res.ok ? 'ok' : 'err', text: data.message || 'Test email attempt finished.' });
    } finally {
      setTestEmailBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Recovery Token Panel */}
      <div className="glass-panel p-6 space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider flex items-center gap-2">
            <KeyRound size={15} style={{ color: 'var(--action-primary)' }} /> Recovery Token (Spare Key)
          </h3>
          {status && (
            <span
              className="px-2 py-0.5 text-[10px] font-semibold border uppercase"
              style={{
                borderRadius: 'var(--card-radius)',
                borderColor: status.exists ? 'var(--status-success)' : 'var(--status-warning)',
                color: status.exists ? 'var(--status-success)' : 'var(--status-warning)',
              }}
            >
              {status.exists ? 'Active' : 'Not set up yet'}
            </span>
          )}
        </div>

        <p style={{ color: 'var(--text-muted)' }}>
          The server only keeps a scrambled one-way hash of your token&apos;s verifier — it can never read your token or unlock a local vault.
          {status?.policy === 'token-and-email'
            ? ' Workspace policy: Token + Email link required to reset a password.'
            : ' Workspace policy: Token only (lets you reset immediately without waiting for email).'}
        </p>

        {status?.exists && (
          <div className="grid sm:grid-cols-2 gap-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
            <div>Created: <strong style={{ color: 'var(--text-primary)' }}>{status.createdAt ? new Date(status.createdAt).toLocaleString() : '—'}</strong></div>
            <div>Last used: <strong style={{ color: 'var(--text-primary)' }}>{status.lastUsedAt ? new Date(status.lastUsedAt).toLocaleString() : 'Never'}</strong></div>
          </div>
        )}

        {msg && (
          <div role="status" aria-live="polite" className="p-2.5 border flex items-center gap-2" style={{ borderRadius: 'var(--card-radius)', borderColor: msg.kind === 'ok' ? 'var(--status-success)' : 'var(--status-danger)' }}>
            {msg.kind === 'ok' ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
            <span>{msg.text}</span>
          </div>
        )}

        {freshTokenOnce ? (
          <RecoveryTokenStep
            token={freshTokenOnce}
            accountLabel={userEmail || 'your account'}
            title="Save your NEW Recovery Token"
            submitLabel="Done — hide token"
            onConfirmed={() => setFreshTokenOnce('')}
          />
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleShowStored}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 border font-medium"
                style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}
              >
                <Eye size={13} /> Show token
              </button>
              <button
                type="button"
                onClick={async () => {
                  await copyTextSafely('');
                  setShowStoredNotice(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 border font-medium"
                style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}
              >
                <Copy size={13} /> Copy note
              </button>
            </div>

            {showStoredNotice && (
              <div className="p-2.5 border text-[11px]" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)', color: 'var(--text-muted)' }}>
                Token not stored on this device. Regenerate below to see and save a new one (auto-hides after 30s).
              </div>
            )}

            <form onSubmit={handleRegenerate} className="pt-3 border-t space-y-2.5" style={{ borderColor: 'var(--border-hairline)' }}>
              <div className="font-medium">
                {status?.exists ? 'Regenerate Recovery Token' : 'Generate your Recovery Token'}
              </div>
              {status?.exists && (
                <p className="text-[11px]" style={{ color: 'var(--status-warning)' }}>
                  Old printed or saved copies stop working immediately.
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={stepUpPassword}
                  onChange={(e) => setStepUpPassword(e.target.value)}
                  placeholder="Re-enter your current password to confirm"
                  className="flex-1 min-w-[220px] border px-3 py-1.5"
                  style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}
                />
                <button
                  type="submit"
                  disabled={busy || !stepUpPassword}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 font-semibold disabled:opacity-50"
                  style={{ background: 'var(--action-primary)', color: 'var(--action-primary-fg)', borderRadius: 'var(--card-radius)' }}
                >
                  <RefreshCw size={13} /> {busy ? 'Generating...' : status?.exists ? 'Regenerate token' : 'Generate token'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>

      {/* Help & Server Status Card */}
      <div className="glass-panel p-6 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider flex items-center gap-2">
            <BookOpen size={15} style={{ color: 'var(--action-primary)' }} /> Help &amp; Self-Hosting Status
          </h3>
          <Link href="/setup-guide" className="underline text-[11px]" style={{ color: 'var(--action-primary)' }}>
            Open Setup Guide
          </Link>
        </div>

        <p style={{ color: 'var(--text-muted)' }}>
          Need to connect a team server, check backups, or hand off setup to IT? Everything is explained in plain English in the Setup Guide.
        </p>

        {userRole === 'ADMIN' && (
          <div className="space-y-3 pt-2 border-t" style={{ borderColor: 'var(--border-hairline)' }}>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleRunDoctor()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 border font-medium"
                style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}
              >
                <Activity size={13} /> Run System Health Check
              </button>
              <button
                type="button"
                disabled={testEmailBusy}
                onClick={() => void handleSendTestEmail()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 border font-medium disabled:opacity-50"
                style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}
              >
                <Mail size={13} /> {testEmailBusy ? 'Sending...' : 'Send Test Email'}
              </button>
            </div>

            {doctor && (
              <div className="space-y-1.5 pt-1">
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Version <strong>v{doctor.version}</strong> · Email (SMTP): <strong>{doctor.smtpConfigured ? 'Configured' : 'Not configured'}</strong> · Overall: <strong className="uppercase">{doctor.overall}</strong>
                </div>
                {doctor.checks.map((c) => (
                  <div key={c.id} className="p-2 border text-[11px]" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
                    <strong>{c.status.toUpperCase()} · {c.label}:</strong> {c.detail}{' '}
                    {c.status !== 'ok' && <span style={{ color: 'var(--text-muted)' }}>Fix: {c.fix}</span>}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
