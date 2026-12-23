'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Shield, Download, Upload, CheckCircle2, AlertCircle, Palette, KeyRound, FileSpreadsheet } from 'lucide-react';
import { validateEnterpriseAccentHue } from '@/lib/theme';

export default function EnterpriseAdminPage() {
  const [settings, setSettings] = useState<any>(null);
  const [usage, setUsage] = useState<{ users: number; projects: number; tasks: number; activeSessions: number } | null>(null);
  const [ipText, setIpText] = useState('');
  const [csvText, setCsvText] = useState('title,priority,status\nAudit SSO metadata,HIGH,TODO\nReview quarterly budget,MEDIUM,IN_PROGRESS');
  const [importSource, setImportSource] = useState<'csv' | 'jira' | 'asana' | 'trello'>('csv');
  const [importPreview, setImportPreview] = useState<any>(null);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const notify = (kind: 'ok' | 'err', text: string) => {
    setToast({ kind, text });
    window.setTimeout(() => setToast(null), 5000);
  };

  const load = useCallback(async () => {
    const res = await fetch('/api/admin/enterprise-settings');
    if (res.ok) {
      const d = await res.json();
      setSettings(d.settings);
      setUsage(d.usage);
      setIpText((d.settings?.ipAllowlist || []).join(', '));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async (override?: Record<string, unknown>) => {
    if (!settings) return;
    const payload = {
      ...settings,
      ipAllowlist: ipText.split(',').map((s) => s.trim()).filter(Boolean),
      ...override,
    };
    const res = await fetch('/api/admin/enterprise-settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const d = await res.json();
    if (!res.ok) return notify('err', d.error || 'Failed to save enterprise settings.');
    setSettings(d.settings);
    notify('ok', 'Enterprise settings saved and recorded in audit log.');
  };

  const runDryImport = async () => {
    const res = await fetch('/api/admin/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source: importSource, dryRun: true, csvText }),
    });
    const d = await res.json();
    if (!res.ok) return notify('err', d.error || 'Dry-run failed.');
    setImportPreview(d);
    notify('ok', `Dry-run complete: ${d.validCount} valid row(s), ${d.skippedCount} skipped.`);
  };

  const revokeIntegration = (id: string) => {
    if (!settings) return;
    const nextIntegrations = settings.integrations.map((i: any) =>
      i.id === id ? { ...i, status: i.status === 'ACTIVE' ? 'REVOKED' : 'ACTIVE' } : i
    );
    void save({ integrations: nextIntegrations });
  };

  if (!settings) {
    return (
      <div className="p-6 text-xs" style={{ color: 'var(--text-muted)' }}>
        Loading enterprise governance console...
      </div>
    );
  }

  const hueStatus = validateEnterpriseAccentHue(Number(settings.brandAccentHue));

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b pb-4" style={{ borderColor: 'var(--border-hairline)' }}>
        <div>
          <h1 className="text-lg font-semibold flex items-center gap-2">
            <Shield size={18} strokeWidth={1.75} style={{ color: 'var(--action-primary)' }} />
            Enterprise Governance & Identity
          </h1>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            SSO/SCIM, security policies, retention, integrations, branding, and imports.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          <a href="/api/admin/audit-export?format=csv" className="inline-flex items-center gap-1.5 px-3 py-1.5 border font-medium" style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
            <Download size={13} /> Export Audit CSV
          </a>
          <a href="/api/admin/audit-export?format=json" className="inline-flex items-center gap-1.5 px-3 py-1.5 border font-medium" style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
            <Download size={13} /> Export Audit JSON
          </a>
          <Link href="/trust" className="inline-flex items-center gap-1.5 px-3 py-1.5 border font-medium" style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
            Trust center
          </Link>
        </div>
      </header>

      {toast && (
        <div role="status" className="p-3 border text-xs flex items-center gap-2" style={{ borderRadius: 'var(--card-radius)', borderColor: toast.kind === 'ok' ? 'var(--status-success)' : 'var(--status-danger)' }}>
          {toast.kind === 'ok' ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
          <span>{toast.text}</span>
        </div>
      )}

      {usage && (
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 tabular-data">
          {[
            { label: 'Active seats', value: usage.users },
            { label: 'Projects', value: usage.projects },
            { label: 'Tasks', value: usage.tasks },
            { label: 'Live sessions', value: usage.activeSessions },
          ].map((item) => (
            <div key={item.label} className="glass-panel p-3">
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>{item.label}</div>
              <div className="text-xl font-semibold mt-0.5">{item.value}</div>
            </div>
          ))}
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="glass-panel p-4 space-y-3 text-xs">
          <h2 className="font-semibold flex items-center gap-1.5"><KeyRound size={14} /> SSO, SCIM & Security Policy</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className="space-y-1">
              <span style={{ color: 'var(--text-muted)' }}>SSO Provider</span>
              <select value={settings.ssoProvider} onChange={(e) => setSettings({ ...settings, ssoProvider: e.target.value })} className="w-full border px-2.5 py-1.5" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
                <option value="none">Disabled (local auth)</option>
                <option value="saml">SAML 2.0</option>
                <option value="oidc">OIDC</option>
              </select>
            </label>
            <label className="space-y-1">
              <span style={{ color: 'var(--text-muted)' }}>Max session hours</span>
              <input type="number" min={1} max={720} value={settings.maxSessionHours} onChange={(e) => setSettings({ ...settings, maxSessionHours: Number(e.target.value) })} className="w-full border px-2.5 py-1.5 tabular-data" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }} />
            </label>
          </div>
          <label className="block space-y-1">
            <span style={{ color: 'var(--text-muted)' }}>SSO Issuer URL</span>
            <input value={settings.ssoIssuerUrl} onChange={(e) => setSettings({ ...settings, ssoIssuerUrl: e.target.value })} placeholder="https://idp.company.com" className="w-full border px-2.5 py-1.5 font-mono" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }} />
          </label>
          <label className="block space-y-1">
            <span style={{ color: 'var(--text-muted)' }}>IP Allowlist (comma-separated CIDRs/IPs)</span>
            <input value={ipText} onChange={(e) => setIpText(e.target.value)} placeholder="10.0.0.0/8, 203.0.113.5" className="w-full border px-2.5 py-1.5 font-mono" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }} />
          </label>
          <div className="flex flex-wrap gap-4 pt-1">
            <label className="flex items-center gap-2"><input type="checkbox" checked={settings.scimEnabled} onChange={(e) => setSettings({ ...settings, scimEnabled: e.target.checked })} /> SCIM provisioning</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={settings.enforceMfa} onChange={(e) => setSettings({ ...settings, enforceMfa: e.target.checked })} /> Enforce MFA policy</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={settings.legalHoldEnabled} onChange={(e) => setSettings({ ...settings, legalHoldEnabled: e.target.checked })} /> Legal hold</label>
          </div>
          <button type="button" onClick={() => void save()} className="px-3.5 py-1.5 font-semibold" style={{ background: 'var(--action-primary)', color: 'var(--action-primary-fg)', borderRadius: 'var(--card-radius)' }}>
            Save policies
          </button>
        </section>

        <section className="glass-panel p-4 space-y-3 text-xs">
          <h2 className="font-semibold flex items-center gap-1.5"><Palette size={14} /> Governance, Residency & Branding</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className="space-y-1">
              <span style={{ color: 'var(--text-muted)' }}>Retention (days)</span>
              <input type="number" min={30} max={3650} value={settings.retentionDays} onChange={(e) => setSettings({ ...settings, retentionDays: Number(e.target.value) })} className="w-full border px-2.5 py-1.5 tabular-data" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }} />
            </label>
            <label className="space-y-1">
              <span style={{ color: 'var(--text-muted)' }}>Data region</span>
              <input value={settings.dataRegion} onChange={(e) => setSettings({ ...settings, dataRegion: e.target.value })} className="w-full border px-2.5 py-1.5" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }} />
            </label>
          </div>
          <label className="block space-y-1">
            <span style={{ color: 'var(--text-muted)' }}>SIEM Webhook URL</span>
            <input value={settings.siemWebhookUrl} onChange={(e) => setSettings({ ...settings, siemWebhookUrl: e.target.value })} placeholder="https://siem.company.com/ingest" className="w-full border px-2.5 py-1.5 font-mono" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span style={{ color: 'var(--text-muted)' }}>Workspace product name</span>
              <input value={settings.brandName} onChange={(e) => setSettings({ ...settings, brandName: e.target.value })} className="w-full border px-2.5 py-1.5" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }} />
            </label>
            <label className="space-y-1">
              <span style={{ color: 'var(--text-muted)' }}>Accent hue (0–360, non-violet)</span>
              <input type="number" min={0} max={360} value={settings.brandAccentHue} onChange={(e) => setSettings({ ...settings, brandAccentHue: Number(e.target.value) })} className="w-full border px-2.5 py-1.5 tabular-data" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }} />
            </label>
          </div>
          {!hueStatus.valid && (
            <p className="text-[11px]" style={{ color: 'var(--status-danger)' }}>{hueStatus.error}</p>
          )}
          <div className="space-y-1.5 pt-1">
            <div className="font-semibold" style={{ color: 'var(--text-muted)' }}>Integrations inventory</div>
            {settings.integrations.map((intg: any) => (
              <div key={intg.id} className="flex items-center justify-between border px-2.5 py-1.5" style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
                <span>{intg.name} <span className="font-mono text-[10px]" style={{ color: 'var(--text-faint)' }}>({intg.scope})</span></span>
                <button type="button" onClick={() => revokeIntegration(intg.id)} className="text-[11px] font-semibold underline" style={{ color: intg.status === 'ACTIVE' ? 'var(--status-danger)' : 'var(--status-success)' }}>
                  {intg.status === 'ACTIVE' ? 'Revoke' : 'Enable'}
                </button>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className="glass-panel p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold flex items-center gap-1.5"><FileSpreadsheet size={14} /> Import from Jira / Asana / Trello / CSV (Dry-Run Preview)</h2>
          <select value={importSource} onChange={(e) => setImportSource(e.target.value as any)} className="border px-2 py-1" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
            <option value="csv">CSV</option>
            <option value="jira">Jira CSV</option>
            <option value="asana">Asana CSV</option>
            <option value="trello">Trello Export</option>
          </select>
        </div>
        <textarea rows={4} value={csvText} onChange={(e) => setCsvText(e.target.value)} className="w-full border px-3 py-2 font-mono text-xs" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }} />
        <button type="button" onClick={() => void runDryImport()} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 font-semibold" style={{ background: 'var(--action-primary)', color: 'var(--action-primary-fg)', borderRadius: 'var(--card-radius)' }}>
          <Upload size={13} /> Validate & Preview Dry-Run
        </button>
        {importPreview && (
          <div className="border p-3 space-y-1.5 tabular-data" style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
            <div>Valid: <strong>{importPreview.validCount}</strong> · Skipped: <strong>{importPreview.skippedCount}</strong></div>
            <ul className="space-y-1 font-mono text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              {importPreview.preview?.map((row: any) => (
                <li key={row.index}>#{row.index} [{row.priority}] {row.title} ({row.status})</li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
