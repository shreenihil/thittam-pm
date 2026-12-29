'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  HelpCircle,
  Server,
  Database,
  Activity,
} from 'lucide-react';
import providersData from '../../../providers.json';
import { estimateFirestoreMonthlyCost } from '@/lib/backends/contracts';
import { copyTextSafely } from '@/lib/compat';
import { ThemeDensityControls } from '@/components/ui/ThemeDensityControls';

export function HostingWizardPanel() {
  const [selectedHostId, setSelectedHostId] = useState('hostinger-vps');
  const [selectedBackendId, setSelectedBackendId] = useState('built-in');
  const [teamSize, setTeamSize] = useState(25);
  const [needsRealtime, setNeedsRealtime] = useState(true);
  const [comfort, setComfort] = useState<'beginner' | 'it'>('beginner');
  const [liveCaps, setLiveCaps] = useState<{
    hostProfile: string;
    recommendedTransport: string;
    db: string;
    recommendedPoolSize: number;
    limitedProfileNotice: string | null;
    cronEndpoints: string[];
  } | null>(null);
  const [metrics, setMetrics] = useState<{
    uptimeSeconds: number;
    memoryRssMb: number;
    activeSessions: number;
    dbQueue: { pending: number; failed: number };
    concurrency: { deadlockRetries: number; optimisticConflicts: number };
  } | null>(null);
  const [fbUsers, setFbUsers] = useState(100);
  const [fbReads, setFbReads] = useState(150);
  const [fbWrites, setFbWrites] = useState(25);
  const [copiedMsg, setCopiedMsg] = useState('');

  useEffect(() => {
    fetch('/api/capabilities')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setLiveCaps(d))
      .catch(() => {});
    fetch('/api/metrics')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setMetrics(d))
      .catch(() => {});
  }, []);

  const selectedHost = providersData.hosts.find((h) => h.id === selectedHostId) ?? providersData.hosts[0];
  const selectedBackend = providersData.backends.find((b) => b.id === selectedBackendId) ?? providersData.backends[0];

  const recommendation = useMemo(() => {
    if (teamSize <= 5 && comfort === 'beginner') {
      return { host: 'local-pc', backend: 'built-in', reason: 'Smallest team & zero hosting bill — start locally and migrate anytime.' };
    }
    if (comfort === 'beginner' && !needsRealtime && teamSize <= 50) {
      return { host: 'hostinger-managed', backend: 'built-in', reason: 'No Linux/Docker needed. Managed Node zip + MySQL + cron endpoints keep ops simple.' };
    }
    return { host: 'hostinger-vps', backend: 'built-in', reason: 'Best balance for live WebSockets, 500–1000+ concurrent users, PostgreSQL + PgBouncer, and auto-HTTPS.' };
  }, [teamSize, needsRealtime, comfort]);

  const fbEstimate = useMemo(
    () => estimateFirestoreMonthlyCost({ activeUsers: fbUsers, readsPerUserPerDay: fbReads, writesPerUserPerDay: fbWrites }),
    [fbUsers, fbReads, fbWrites]
  );

  const copyLine = async (line: string) => {
    const ok = await copyTextSafely(line);
    setCopiedMsg(ok ? 'Copied.' : 'Copy blocked — select manually.');
    window.setTimeout(() => setCopiedMsg(''), 2000);
  };

  return (
    <div className="space-y-4 text-xs">
      {/* Honest live runtime capability banner */}
      {liveCaps?.limitedProfileNotice && (
        <div role="status" className="p-3 border flex items-start gap-2" style={{ borderColor: 'var(--status-warning)', background: 'var(--surface-raised)', borderRadius: 'var(--card-radius)' }}>
          <AlertTriangle size={15} style={{ color: 'var(--status-warning)' }} className="shrink-0 mt-0.5" />
          <span>{liveCaps.limitedProfileNotice}</span>
        </div>
      )}

      {/* Decision Helper */}
      <section className="glass-panel p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <HelpCircle size={15} style={{ color: 'var(--action-primary)' }} /> Not sure what to pick? Help me choose
          </h2>
          <ThemeDensityControls />
        </div>
        <div className="grid sm:grid-cols-3 gap-2.5">
          <label className="space-y-1">
            <span style={{ color: 'var(--text-muted)' }}>Team size</span>
            <input type="number" min={1} max={10000} value={teamSize} onChange={(e) => setTeamSize(Number(e.target.value) || 1)} className="w-full border px-2.5 py-1.5 tabular-data" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }} />
          </label>
          <label className="space-y-1">
            <span style={{ color: 'var(--text-muted)' }}>Technical comfort</span>
            <select value={comfort} onChange={(e) => setComfort(e.target.value as 'beginner' | 'it')} className="w-full border px-2.5 py-1.5" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
              <option value="beginner">Prefer simple panel / no Linux</option>
              <option value="it">Comfortable with Docker / VPS</option>
            </select>
          </label>
          <label className="flex items-end gap-2 pb-1.5 cursor-pointer">
            <input type="checkbox" checked={needsRealtime} onChange={(e) => setNeedsRealtime(e.target.checked)} />
            <span>Need instant live updates (WebSockets)</span>
          </label>
        </div>
        <div className="p-3 border flex flex-wrap items-center justify-between gap-2" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--action-primary)', borderRadius: 'var(--card-radius)' }}>
          <div>
            <strong>Recommended:</strong> {providersData.hosts.find((h) => h.id === recommendation.host)?.name} + Built-in API —{' '}
            <span style={{ color: 'var(--text-muted)' }}>{recommendation.reason}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setSelectedHostId(recommendation.host);
              setSelectedBackendId(recommendation.backend);
            }}
            className="px-3 py-1 font-semibold"
            style={{ background: 'var(--action-primary)', color: 'var(--action-primary-fg)', borderRadius: 'var(--card-radius)' }}
          >
            Apply pick
          </button>
        </div>
      </section>

      {/* Host Selector & Tailored Package/Cron Output */}
      <section className="glass-panel p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold flex items-center gap-2"><Server size={15} style={{ color: 'var(--action-primary)' }} /> Where will you host?</h2>
          <span className="text-[11px]" style={{ color: 'var(--text-faint)' }}>Provider facts verified: {providersData.lastVerified}</span>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {providersData.hosts.map((h) => (
            <button
              key={h.id}
              type="button"
              onClick={() => setSelectedHostId(h.id)}
              className="p-3 border text-left space-y-1"
              style={{
                background: 'var(--surface-canvas)',
                borderColor: selectedHostId === h.id ? 'var(--action-primary)' : 'var(--border-hairline)',
                borderRadius: 'var(--card-radius)',
              }}
            >
              <div className="font-semibold">{h.name}</div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>Profile: {h.profile} · DB: {h.defaultDb}</div>
            </button>
          ))}
        </div>

        <div className="p-3 border space-y-2" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
          <div><strong>{selectedHost.name}:</strong> {selectedHost.summary}</div>
          <div style={{ color: 'var(--text-muted)' }}><strong>Trade-offs:</strong> {selectedHost.tradeoffs}</div>
          <div>
            <strong>Package command:</strong>{' '}
            <code>
              {selectedHost.profile === 'managed'
                ? 'npm run package:managed && npm run verify:managed'
                : selectedHost.profile === 'static'
                  ? 'npm run package:static'
                  : selectedHost.profile === 'vps'
                    ? './scripts/install_cloud.sh'
                    : './start.sh'}
            </code>
          </div>
          {selectedHost.cronPanel && (
            <div className="space-y-1 pt-2 border-t" style={{ borderColor: 'var(--border-hairline)' }}>
              <div className="font-semibold">Copy-paste cron lines for hPanel / cPanel (replace placeholder with the secret from your .env):</div>
              {[
                '*/2 * * * * curl -fsS -H "x-cron-secret: YOUR_CRON_TOKEN" https://YOUR_DOMAIN/api/cron/jobs',
                '*/5 * * * * curl -fsS -H "x-cron-secret: YOUR_CRON_TOKEN" https://YOUR_DOMAIN/api/cron/reminders',
                '0 3 * * * curl -fsS -H "x-cron-secret: YOUR_CRON_TOKEN" https://YOUR_DOMAIN/api/cron/cleanup',
              ].map((line) => (
                <div key={line} className="flex items-center justify-between gap-2 p-1.5 border font-mono text-[10px] overflow-x-auto" style={{ borderColor: 'var(--border-hairline)' }}>
                  <code className="whitespace-nowrap">{line}</code>
                  <button type="button" onClick={() => void copyLine(line)} className="shrink-0 p-1 border" aria-label="Copy cron command" style={{ borderColor: 'var(--border-hairline)' }}><Copy size={11} /></button>
                </div>
              ))}
            </div>
          )}
          {copiedMsg && <div role="status" className="text-[11px]" style={{ color: 'var(--status-success)' }}><CheckCircle2 size={11} className="inline mr-1" />{copiedMsg}</div>}
          <a href={selectedHost.docsUrl} target="_blank" rel="noreferrer" className="underline text-[11px]" style={{ color: 'var(--action-primary)' }}>
            Official provider docs (verified {selectedHost.lastVerified})
          </a>
        </div>
      </section>

      {/* Backend Comparison Table + Warnings + Firebase Cost Estimator */}
      <section className="glass-panel p-5 space-y-3">
        <h2 className="text-sm font-semibold flex items-center gap-2"><Database size={15} style={{ color: 'var(--action-primary)' }} /> Compare backends</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[11px]">
            <thead>
              <tr className="border-b" style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-muted)' }}>
                <th className="py-1.5 pr-2">Backend</th>
                <th className="py-1.5 pr-2">Cost model</th>
                <th className="py-1.5 pr-2">Ease</th>
                <th className="py-1.5 pr-2">Limits</th>
                <th className="py-1.5">Capabilities</th>
              </tr>
            </thead>
            <tbody>
              {providersData.backends.map((b) => (
                <tr
                  key={b.id}
                  onClick={() => setSelectedBackendId(b.id)}
                  className="border-b cursor-pointer"
                  style={{ borderColor: 'var(--border-hairline)', background: selectedBackendId === b.id ? 'var(--surface-overlay)' : 'transparent' }}
                >
                  <td className="py-2 pr-2 font-semibold">{b.name}</td>
                  <td className="py-2 pr-2">{b.costModel}</td>
                  <td className="py-2 pr-2">{b.ease}</td>
                  <td className="py-2 pr-2" style={{ color: 'var(--text-muted)' }}>{b.limits}</td>
                  <td className="py-2 font-mono text-[10px]">
                    {[
                      b.capabilities.transactions && 'tx',
                      b.capabilities.realtime && 'rt',
                      b.capabilities.joins && 'join',
                      b.capabilities.rls && 'rls',
                    ].filter(Boolean).join(' ')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {selectedBackend.warning && (
          <div className="p-2.5 border flex items-start gap-2" style={{ borderColor: 'var(--status-warning)', borderRadius: 'var(--card-radius)' }}>
            <AlertTriangle size={14} style={{ color: 'var(--status-warning)' }} className="shrink-0 mt-0.5" />
            <span>{selectedBackend.warning}</span>
          </div>
        )}

        {selectedBackendId === 'firebase' && (
          <div className="p-3 border space-y-2" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
            <div className="font-semibold">Firestore Monthly Cost Estimator (approximate Blaze list rates)</div>
            <div className="grid sm:grid-cols-3 gap-2 tabular-data">
              <label>Active users <input type="number" min={1} value={fbUsers} onChange={(e) => setFbUsers(Number(e.target.value) || 1)} className="w-full border px-2 py-1 mt-0.5" style={{ background: 'var(--surface-raised)', borderColor: 'var(--border-hairline)' }} /></label>
              <label>Reads/user/day <input type="number" min={1} value={fbReads} onChange={(e) => setFbReads(Number(e.target.value) || 1)} className="w-full border px-2 py-1 mt-0.5" style={{ background: 'var(--surface-raised)', borderColor: 'var(--border-hairline)' }} /></label>
              <label>Writes/user/day <input type="number" min={1} value={fbWrites} onChange={(e) => setFbWrites(Number(e.target.value) || 1)} className="w-full border px-2 py-1 mt-0.5" style={{ background: 'var(--surface-raised)', borderColor: 'var(--border-hairline)' }} /></label>
            </div>
            <div className="tabular-data">
              Est. <strong>{fbEstimate.totalReads.toLocaleString()}</strong> reads &amp; <strong>{fbEstimate.totalWrites.toLocaleString()}</strong> writes/mo →{' '}
              <strong>~${fbEstimate.estimatedUsd}/mo</strong>. <span style={{ color: 'var(--text-muted)' }}>{fbEstimate.warning}</span>
            </div>
          </div>
        )}
      </section>

      {/* Capacity & Health Admin Card */}
      <section className="glass-panel p-5 space-y-2">
        <h2 className="text-sm font-semibold flex items-center gap-2"><Activity size={15} style={{ color: 'var(--action-primary)' }} /> Capacity &amp; Health</h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2 tabular-data">
          <div className="p-2.5 border" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
            <div className="text-[10px]" style={{ color: 'var(--text-faint)' }}>Host profile</div>
            <div className="font-semibold uppercase">{liveCaps?.hostProfile || 'local'}</div>
          </div>
          <div className="p-2.5 border" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
            <div className="text-[10px]" style={{ color: 'var(--text-faint)' }}>Realtime transport</div>
            <div className="font-semibold">{liveCaps?.recommendedTransport || 'websocket'}</div>
          </div>
          <div className="p-2.5 border" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
            <div className="text-[10px]" style={{ color: 'var(--text-faint)' }}>DB / pool size</div>
            <div className="font-semibold">{liveCaps?.db || 'sqlite'} (pool {liveCaps?.recommendedPoolSize ?? 1})</div>
          </div>
          <div className="p-2.5 border" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
            <div className="text-[10px]" style={{ color: 'var(--text-faint)' }}>Queue depth / retries</div>
            <div className="font-semibold">{metrics ? `${metrics.dbQueue.pending} pending · ${metrics.concurrency.deadlockRetries} retries` : 'Sign in as Admin'}</div>
          </div>
        </div>
      </section>
    </div>
  );
}
