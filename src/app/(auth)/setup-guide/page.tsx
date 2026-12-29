'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Copy,
  Download,
  HardDrive,
  Server,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Wrench,
} from 'lucide-react';
import { BrandMark } from '@/components/ui/BrandMark';
import { HostingWizardPanel } from '@/components/setup/HostingWizardPanel';
import { copyTextSafely } from '@/lib/compat';

type OsTab = 'mac' | 'windows' | 'linux';

interface ConnCheck {
  id: string;
  label: string;
  status: 'pass' | 'warn' | 'fail';
  detail: string;
  fix: string;
}

const COMMANDS = {
  localRun: {
    mac: 'chmod +x start.sh && ./start.sh',
    linux: 'chmod +x start.sh && ./start.sh',
    windows: 'start.bat',
  },
  cloudInstall: {
    mac: 'chmod +x scripts/install_cloud.sh && ./scripts/install_cloud.sh',
    linux: 'chmod +x scripts/install_cloud.sh && ./scripts/install_cloud.sh',
    windows: 'docker compose up -d --build',
  },
  doctor: {
    mac: './scripts/doctor.sh',
    linux: './scripts/doctor.sh',
    windows: 'docker compose ps && curl http://localhost:3000/api/health',
  },
  backup: {
    mac: 'docker compose exec postgres pg_dump -U thittam thittam_pm > backup.sql',
    linux: 'docker compose exec postgres pg_dump -U thittam thittam_pm > backup.sql',
    windows: 'docker compose exec postgres pg_dump -U thittam thittam_pm > backup.sql',
  },
  restore: {
    mac: 'cat backup.sql | docker compose exec -T postgres psql -U thittam thittam_pm',
    linux: 'cat backup.sql | docker compose exec -T postgres psql -U thittam thittam_pm',
    windows: 'type backup.sql | docker compose exec -T postgres psql -U thittam thittam_pm',
  },
  update: {
    mac: 'git pull && docker compose up -d --build',
    linux: 'git pull && docker compose up -d --build',
    windows: 'git pull && docker compose up -d --build',
  },
};

function CopyCmd({ cmd, onCopied }: { cmd: string; onCopied: (m: string) => void }) {
  return (
    <div
      className="flex items-center justify-between gap-2 p-2.5 border font-mono text-[11px] overflow-x-auto"
      style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}
    >
      <code className="whitespace-nowrap">{cmd}</code>
      <button
        type="button"
        onClick={async () => {
          const ok = await copyTextSafely(cmd);
          onCopied(ok ? 'Command copied.' : 'Copy blocked — select and copy manually.');
        }}
        className="shrink-0 inline-flex items-center gap-1 px-2 py-1 border text-[11px]"
        style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}
      >
        <Copy size={11} /> Copy
      </button>
    </div>
  );
}

export default function SetupGuidePage() {
  const [osTab, setOsTab] = useState<OsTab>('mac');
  const [backendUrl, setBackendUrl] = useState('http://localhost:3000');
  const [checking, setChecking] = useState(false);
  const [checks, setChecks] = useState<ConnCheck[] | null>(null);
  const [connOk, setConnOk] = useState<boolean | null>(null);
  const [notice, setNotice] = useState('');
  const [advancedOpen, setAdvancedOpen] = useState(false);

  const showNotice = (text: string) => {
    setNotice(text);
    window.setTimeout(() => setNotice(''), 2500);
  };

  const handleDownloadItChecklist = () => {
    const doc = [
      'THITTAM PM — ONE-PAGE IT HANDOVER CHECKLIST',
      '===========================================',
      '',
      'Ports required:',
      '  - 80/tcp & 443/tcp (HTTPS via included Caddy reverse proxy)',
      '  - 3000/tcp (internal app port only; do not expose directly on the internet)',
      '',
      'Database:',
      '  - PostgreSQL 16 (included in docker-compose.yml with persistent volume pg_data)',
      '  - SQLite supported only for single-computer local testing',
      '',
      'Email (SMTP):',
      '  - Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM in .env',
      '  - Used for invites, email verification, and security alerts',
      '',
      'Backups:',
      '  - Daily pg_dump of database + uploads_data Docker volume',
      '  - Test restoring into a scratch database once per month',
      '',
      'Health checks:',
      '  - GET /api/health  (liveness)',
      '  - GET /api/ready   (database readiness)',
      '  - GET /api/admin/doctor (admin diagnostic report)',
      '',
    ].join('\n');
    const blob = new Blob([doc], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'thittam-it-checklist.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleTestConnection = async (e: React.FormEvent) => {
    e.preventDefault();
    setChecking(true);
    setChecks(null);
    setConnOk(null);
    try {
      const res = await fetch('/api/setup/test-connection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: backendUrl }),
      });
      const data = await res.json();
      setChecks(Array.isArray(data.checks) ? data.checks : []);
      setConnOk(Boolean(data.ok));
    } catch {
      setConnOk(false);
      setChecks([
        {
          id: 'reachable',
          label: 'Connection test',
          status: 'fail',
          detail: 'Could not run the connection test.',
          fix: 'Make sure the app is running and try again.',
        },
      ]);
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="min-h-dvh-safe py-8 px-4" style={{ background: 'var(--surface-canvas)', color: 'var(--text-primary)' }}>
      <div className="max-w-3xl mx-auto space-y-5 text-xs">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b pb-4" style={{ borderColor: 'var(--border-hairline)' }}>
          <div>
            <BrandMark name="Thittam Setup Guide" size={24} />
            <p className="mt-1" style={{ color: 'var(--text-muted)' }}>
              Plain-English steps to run Thittam on your own device or for your whole team.
            </p>
          </div>
          <Link href="/login" className="inline-flex items-center gap-1 px-3 py-1.5 border font-medium" style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
            <ArrowLeft size={13} /> Back to Sign In
          </Link>
        </header>

        {/* Glossary */}
        <div className="p-3 border flex flex-wrap gap-x-6 gap-y-1" style={{ background: 'var(--surface-panel)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)', color: 'var(--text-muted)' }}>
          <span><strong style={{ color: 'var(--text-primary)' }}>Server</strong> = a computer that stays on</span>
          <span><strong style={{ color: 'var(--text-primary)' }}>Backend</strong> = where your team&apos;s data is saved</span>
        </div>

        {notice && (
          <div role="status" aria-live="polite" className="p-2.5 border flex items-center gap-2" style={{ borderColor: 'var(--status-success)', borderRadius: 'var(--card-radius)' }}>
            <CheckCircle2 size={14} /> <span>{notice}</span>
          </div>
        )}

        <HostingWizardPanel />

        {/* Step 1: Choose */}
        <section className="glass-panel p-5 space-y-3">
          <h2 className="text-sm font-semibold">Step 1 — Choose how you want to use Thittam</h2>
          <div className="grid sm:grid-cols-2 gap-3">
            <Link href="/local" className="p-4 border space-y-1.5 hover:opacity-90" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
              <div className="font-semibold flex items-center gap-2"><HardDrive size={15} style={{ color: 'var(--action-primary)' }} /> Just me, on this device</div>
              <p style={{ color: 'var(--text-muted)' }}>Nothing to host. Your data stays encrypted right on your computer.</p>
            </Link>
            <a href="#step-host" className="p-4 border space-y-1.5 hover:opacity-90" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
              <div className="font-semibold flex items-center gap-2"><Server size={15} style={{ color: 'var(--action-primary)' }} /> My team, on our own server</div>
              <p style={{ color: 'var(--text-muted)' }}>Follow Steps 2–5 below to run the ready-made backend together.</p>
            </a>
          </div>
        </section>

        {/* Step 2: Host */}
        <section id="step-host" className="glass-panel p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Step 2 — Start your server</h2>
            <div className="flex gap-1" role="tablist" aria-label="Operating system">
              {(['mac', 'windows', 'linux'] as OsTab[]).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={osTab === tab}
                  onClick={() => setOsTab(tab)}
                  className="px-2.5 py-1 border uppercase text-[10px] font-semibold"
                  style={{
                    borderRadius: 'var(--card-radius)',
                    borderColor: osTab === tab ? 'var(--action-primary)' : 'var(--border-hairline)',
                    color: osTab === tab ? 'var(--action-primary)' : 'var(--text-muted)',
                  }}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="font-semibold">Option A — Try it on my own computer (easiest)</div>
            <p style={{ color: 'var(--text-muted)' }}>One command sets up a safe local copy and opens your browser automatically.</p>
            <CopyCmd cmd={COMMANDS.localRun[osTab]} onCopied={showNotice} />
          </div>

          <div className="space-y-1.5">
            <div className="font-semibold">Option B — Run it on a cheap cloud server (with automatic HTTPS)</div>
            <p style={{ color: 'var(--text-muted)' }}>Installs Docker, creates strong random secrets, turns on free HTTPS with Caddy, and only asks for your domain and email.</p>
            <CopyCmd cmd={COMMANDS.cloudInstall[osTab]} onCopied={showNotice} />
          </div>

          <div className="space-y-1.5">
            <div className="font-semibold">Option C — Hand over to your company&apos;s IT team</div>
            <p style={{ color: 'var(--text-muted)' }}>Download this one-page sheet with ports, database, email, and backup requirements.</p>
            <button
              type="button"
              onClick={handleDownloadItChecklist}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 border font-medium"
              style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}
            >
              <Download size={13} /> Download 1-page IT checklist
            </button>
          </div>
        </section>

        {/* Step 3: Connect backend wizard */}
        <section className="glass-panel p-5 space-y-3">
          <h2 className="text-sm font-semibold">Step 3 — Check your backend connection</h2>
          <p style={{ color: 'var(--text-muted)' }}>
            Enter your server address to test whether everything is reachable, secure, and ready.
          </p>
          <form onSubmit={handleTestConnection} className="flex flex-wrap gap-2">
            <input
              type="text"
              required
              value={backendUrl}
              onChange={(e) => setBackendUrl(e.target.value)}
              placeholder="https://pm.yourcompany.com"
              className="flex-1 min-w-[220px] border px-3 py-2 font-mono"
              style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}
            />
            <button
              type="submit"
              disabled={checking}
              className="px-4 py-2 font-semibold disabled:opacity-50"
              style={{ background: 'var(--action-primary)', color: 'var(--action-primary-fg)', borderRadius: 'var(--card-radius)' }}
            >
              {checking ? 'Testing...' : 'Test Connection'}
            </button>
          </form>

          {checks && (
            <div className="space-y-2 pt-2" aria-live="polite">
              <div className="font-semibold" style={{ color: connOk ? 'var(--status-success)' : 'var(--status-danger)' }}>
                {connOk ? 'Ready to connect!' : 'A few items need attention:'}
              </div>
              {checks.map((c) => (
                <div
                  key={c.id}
                  className="p-2.5 border flex items-start gap-2.5"
                  style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}
                >
                  {c.status === 'pass' ? (
                    <CheckCircle2 size={15} style={{ color: 'var(--status-success)' }} className="shrink-0 mt-0.5" />
                  ) : c.status === 'warn' ? (
                    <AlertTriangle size={15} style={{ color: 'var(--status-warning)' }} className="shrink-0 mt-0.5" />
                  ) : (
                    <XCircle size={15} style={{ color: 'var(--status-danger)' }} className="shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-0.5">
                    <div className="font-semibold">{c.label}</div>
                    <div style={{ color: 'var(--text-muted)' }}>{c.detail}</div>
                    {c.status !== 'pass' && <div style={{ color: 'var(--text-primary)' }}>Fix: {c.fix}</div>}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="pt-2 border-t" style={{ borderColor: 'var(--border-hairline)' }}>
            <button
              type="button"
              onClick={() => setAdvancedOpen((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] font-medium"
              style={{ color: 'var(--text-muted)' }}
            >
              {advancedOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              Advanced: Build or plug in a custom backend
            </button>
            {advancedOpen && (
              <p className="mt-2" style={{ color: 'var(--text-muted)' }}>
                See <code>docs/openapi-registration.yaml</code> and the reference server at <code>docs/reference-backend-server.js</code> for the exact endpoints your backend must implement.
              </p>
            )}
          </div>
        </section>

        {/* Step 4: Owner Account */}
        <section className="glass-panel p-5 space-y-2">
          <h2 className="text-sm font-semibold">Step 4 — Create your owner account</h2>
          <p style={{ color: 'var(--text-muted)' }}>
            On a brand-new server, open the <Link href="/setup" className="underline" style={{ color: 'var(--action-primary)' }}>Owner Setup Wizard</Link>, save your Recovery Token, and if you already created tasks locally, move them over from the <Link href="/local" className="underline" style={{ color: 'var(--action-primary)' }}>Local Vault migration tool</Link>.
          </p>
        </section>

        {/* Step 5: Keep it safe */}
        <section className="glass-panel p-5 space-y-3">
          <h2 className="text-sm font-semibold flex items-center gap-1.5"><Wrench size={14} /> Step 5 — Keep it safe &amp; healthy</h2>
          <div className="space-y-1">
            <div className="font-medium">Health check (doctor)</div>
            <CopyCmd cmd={COMMANDS.doctor[osTab]} onCopied={showNotice} />
          </div>
          <div className="space-y-1">
            <div className="font-medium">Back up your database</div>
            <CopyCmd cmd={COMMANDS.backup[osTab]} onCopied={showNotice} />
          </div>
          <div className="space-y-1">
            <div className="font-medium">Restore from a backup (test this once a month!)</div>
            <CopyCmd cmd={COMMANDS.restore[osTab]} onCopied={showNotice} />
          </div>
          <div className="space-y-1">
            <div className="font-medium">Update the app</div>
            <CopyCmd cmd={COMMANDS.update[osTab]} onCopied={showNotice} />
          </div>
        </section>
      </div>
    </div>
  );
}
