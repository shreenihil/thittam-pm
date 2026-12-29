'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Lock,
  Unlock,
  KeyRound,
  Download,
  Upload,
  Plus,
  Copy,
  CheckCircle2,
  AlertCircle,
  Server,
  HardDrive,
} from 'lucide-react';
import { BrandMark } from '@/components/ui/BrandMark';
import { PassphraseExplainer } from '@/components/auth/PassphraseExplainer';
import { RecoveryTokenStep } from '@/components/auth/RecoveryTokenStep';
import {
  addEncryptedRecord,
  createLocalVaultProfile,
  eraseLocalProfile,
  exportEncryptedArchive,
  importEncryptedArchive,
  loadLocalProfiles,
  migrateLegacyRecoveryKey,
  readAllEncryptedRecords,
  reWrapLocalVaultPassphrase,
  saveLocalProfiles,
  unlockLocalVault,
  zeroKeyMaterial,
  type LocalRecord,
  type LocalVaultV2,
} from '@/lib/registration/localOnlyVault';
import { validateRecoveryTokenChecksum } from '@/lib/registration/recoveryToken';
import { buildDryRunSummary, chunkRecords, computeRecordsChecksum } from '@/lib/registration/migration';
import { validateBackendUrl } from '@/lib/registration/ssrf';

export default function LocalVaultPage() {
  const [profiles, setProfiles] = useState<LocalVaultV2[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [mode, setMode] = useState<'list' | 'create' | 'recovery' | 'unlocked' | 'forgot' | 'unrecoverable'>('list');

  // Create form
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [wipeAfter, setWipeAfter] = useState('');
  const [recoveryKeyOnce, setRecoveryKeyOnce] = useState('');
  const [createStep, setCreateStep] = useState<'profile' | 'passphrase'>('profile');

  // Forgot passphrase / erase confirmation
  const [forgotToken, setForgotToken] = useState('');
  const [forgotNewPass, setForgotNewPass] = useState('');
  const [eraseConfirmText, setEraseConfirmText] = useState('');

  // Unlock form
  const [unlockSecret, setUnlockSecret] = useState('');
  const [unlockMethod, setUnlockMethod] = useState<'passphrase' | 'recovery'>('passphrase');

  // Unlocked memory state (cleared on lock/tab close!)
  const dekRef = useRef<Uint8Array | null>(null);
  const [records, setRecords] = useState<LocalRecord[]>([]);
  const [newTitle, setNewTitle] = useState('');
  const [newKind, setNewKind] = useState<LocalRecord['kind']>('task');

  // Import & Backend Migration
  const [importText, setImportText] = useState('');
  const [backendUrl, setBackendUrl] = useState('');
  const [dryRunResult, setDryRunResult] = useState<{ total: number; byKind: Record<string, number>; checksum: string } | null>(null);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const selected = profiles.find((p) => p.profileId === selectedId) ?? profiles[0] ?? null;

  const lockVault = useCallback((notice?: string) => {
    zeroKeyMaterial(dekRef.current);
    dekRef.current = null;
    setRecords([]);
    setUnlockSecret('');
    setMode((m) => (m === 'recovery' ? m : 'list'));
    if (notice) setMsg({ kind: 'ok', text: notice });
  }, []);

  useEffect(() => {
    const loaded = loadLocalProfiles();
    setProfiles(loaded);
    if (loaded.length > 0) setSelectedId(loaded[0].profileId);
    const onUnload = () => zeroKeyMaterial(dekRef.current);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      zeroKeyMaterial(dekRef.current);
    };
  }, []);

  // Auto-lock on idle timer while unlocked
  useEffect(() => {
    if (mode !== 'unlocked' || !selected) return;
    const idleMs = selected.autoLockIdleMs || 15 * 60 * 1000;
    const timer = window.setTimeout(() => lockVault('Vault auto-locked due to inactivity.'), idleMs);
    return () => window.clearTimeout(timer);
  }, [mode, selected, records, lockVault]);

  const persistProfile = (updated: LocalVaultV2) => {
    setProfiles((prev) => {
      const next = prev.some((p) => p.profileId === updated.profileId)
        ? prev.map((p) => (p.profileId === updated.profileId ? updated : p))
        : [updated, ...prev];
      saveLocalProfiles(next);
      return next;
    });
  };

  const handleCreateWithPassphrase = async (chosenPassphrase: string, remindIn7Days: boolean) => {
    setMsg(null);
    setBusy(true);
    try {
      const wipeNum = wipeAfter.trim() ? Number.parseInt(wipeAfter, 10) : null;
      const { vault, recoveryKey, rawDek } = await createLocalVaultProfile({
        displayName,
        email: email || undefined,
        passphrase: chosenPassphrase,
        wipeAfterFailures: wipeNum,
        remindPassphraseEnabled: remindIn7Days,
      });
      dekRef.current = rawDek;
      persistProfile(vault);
      setSelectedId(vault.profileId);
      setRecoveryKeyOnce(recoveryKey);
      setCreateStep('profile');
      setMode('recovery');
    } catch (err: any) {
      setMsg({ kind: 'err', text: err?.message || 'Failed to create local profile.' });
    } finally {
      setBusy(false);
    }
  };

  const handleForgotRewrap = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setMsg(null);
    setBusy(true);
    try {
      const res = await reWrapLocalVaultPassphrase(selected, forgotToken, forgotNewPass);
      if (!res.ok || !res.vault || !res.newRecoveryToken || !res.rawDek) {
        setMsg({ kind: 'err', text: res.error || 'Could not reset passphrase.' });
        return;
      }
      dekRef.current = res.rawDek;
      persistProfile(res.vault);
      const decrypted = await readAllEncryptedRecords(res.vault, res.rawDek);
      setRecords(decrypted);
      setRecoveryKeyOnce(res.newRecoveryToken);
      setForgotToken('');
      setForgotNewPass('');
      setMode('recovery');
      setMsg({ kind: 'ok', text: 'Passphrase updated without re-encrypting your data. Save your new Recovery Token.' });
    } finally {
      setBusy(false);
    }
  };

  const handleEraseSelected = () => {
    if (!selected || eraseConfirmText.trim().toUpperCase() !== 'ERASE') return;
    const remaining = eraseLocalProfile(selected.profileId);
    setProfiles(remaining);
    setSelectedId(remaining[0]?.profileId || '');
    setEraseConfirmText('');
    setMode('list');
    setMsg({ kind: 'ok', text: 'Local profile erased from this device.' });
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setMsg(null);
    setBusy(true);
    try {
      const clone: LocalVaultV2 = { ...selected };
      const res = await unlockLocalVault(clone, unlockSecret, unlockMethod);
      persistProfile(clone);
      if (!res.ok || !res.dek) {
        setMsg({ kind: 'err', text: res.error || 'Could not unlock vault.' });
        return;
      }
      dekRef.current = res.dek;
      // Seamless migration of legacy recovery keys to HKDF Recovery Token (zero data loss)
      if (clone.recoveryScheme !== 'hkdf-token-v1') {
        const mig = await migrateLegacyRecoveryKey(clone, res.dek);
        if (mig.migrated) {
          persistProfile(mig.vault);
          const decrypted = await readAllEncryptedRecords(mig.vault, res.dek);
          setRecords(decrypted);
          setUnlockSecret('');
          setRecoveryKeyOnce(mig.newRecoveryToken);
          setMode('recovery');
          setMsg({ kind: 'ok', text: 'Your legacy recovery key was upgraded safely. Please save your new Recovery Token.' });
          return;
        }
      }
      const decrypted = await readAllEncryptedRecords(clone, res.dek);
      setRecords(decrypted);
      setUnlockSecret('');
      setMode('unlocked');
      setMsg({ kind: 'ok', text: `Unlocked "${clone.displayName}" locally (zero network calls).` });
    } finally {
      setBusy(false);
    }
  };

  const handleAddRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !dekRef.current || !newTitle.trim()) return;
    const clone: LocalVaultV2 = { ...selected, records: [...selected.records] };
    const created = await addEncryptedRecord(clone, dekRef.current, {
      kind: newKind,
      title: newTitle.trim(),
      payload: { createdLocally: true },
    });
    persistProfile(clone);
    setRecords((r) => [created, ...r]);
    setNewTitle('');
    setMsg({ kind: 'ok', text: `Encrypted ${created.kind} saved with UUIDv7 ${created.id.slice(0, 8)}…` });
  };

  const handleDownloadArchive = () => {
    if (!selected) return;
    const blob = new Blob([exportEncryptedArchive(selected)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `thittam-local-profile-${selected.profileId.slice(0, 8)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportArchive = () => {
    try {
      const imported = importEncryptedArchive(importText);
      persistProfile(imported);
      setSelectedId(imported.profileId);
      setImportText('');
      setMsg({ kind: 'ok', text: `Imported encrypted profile "${imported.displayName}". Unlock to view records.` });
    } catch (err: any) {
      setMsg({ kind: 'err', text: err?.message || 'Invalid archive.' });
    }
  };

  const handleMigrationDryRun = async () => {
    const check = validateBackendUrl(backendUrl, true);
    if (!check.valid || !check.normalizedUrl) {
      setMsg({ kind: 'err', text: check.error || 'Invalid backend URL.' });
      return;
    }
    const summary = buildDryRunSummary(records);
    const checksum = await computeRecordsChecksum(records);
    setDryRunResult({ total: summary.total, byKind: summary.byKind, checksum });
    setMsg({ kind: 'ok', text: `Dry-run ready for ${check.normalizedUrl} (${summary.total} record(s)). Encrypted local copy remains untouched.` });
  };

  const handleMigrateNow = async () => {
    if (!dryRunResult || records.length === 0) return;
    const check = validateBackendUrl(backendUrl, true);
    if (!check.valid || !check.normalizedUrl) {
      setMsg({ kind: 'err', text: check.error || 'Invalid backend URL.' });
      return;
    }
    setBusy(true);
    try {
      const chunks = chunkRecords(records, 25);
      let migrated = 0;
      for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i];
        const checksum = await computeRecordsChecksum(chunk);
        const idempotencyKey = `mig_${selected?.profileId}_${i}_${checksum.slice(0, 12)}`;
        const res = await fetch(`${check.normalizedUrl}/api/migration`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idempotencyKey, checksum, records: chunk }),
        });
        const data = await res.json();
        if (!res.ok) {
          setMsg({ kind: 'err', text: data.error || `Migration paused at chunk ${i + 1} (sign in on the target server first).` });
          return;
        }
        migrated += (data.createdProjects || 0) + (data.createdTasks || 0);
      }
      setMsg({ kind: 'ok', text: `Migration complete (${migrated} created). Local encrypted vault preserved for rollback.` });
    } catch {
      setMsg({ kind: 'err', text: 'Could not reach target backend. Local data is completely safe.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-dvh-safe py-8 px-4" style={{ background: 'var(--surface-canvas)', color: 'var(--text-primary)' }}>
      <div className="max-w-3xl mx-auto space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b pb-4" style={{ borderColor: 'var(--border-hairline)' }}>
          <div>
            <BrandMark name="Thittam Local Vault" size={24} />
            <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
              Using local mode on this device · AES-256-GCM + PBKDF2-SHA256 (600,000 iterations) · Zero network calls
            </p>
          </div>
          <div className="flex gap-2 text-xs">
            <Link href="/login" className="px-3 py-1.5 border font-medium" style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>Server Sign In</Link>
            <button type="button" onClick={() => setMode('create')} className="px-3 py-1.5 font-semibold" style={{ background: 'var(--action-primary)', color: 'var(--action-primary-fg)', borderRadius: 'var(--card-radius)' }}>
              New Local Profile
            </button>
          </div>
        </header>

        <div aria-live="polite">
          {msg && (
            <div role="status" className="p-3 border text-xs flex items-center gap-2" style={{ borderRadius: 'var(--card-radius)', borderColor: msg.kind === 'ok' ? 'var(--status-success)' : 'var(--status-danger)' }}>
              {msg.kind === 'ok' ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
              <span>{msg.text}</span>
            </div>
          )}
        </div>

        {/* CREATE (Step 1: profile info -> Step 2: Passphrase Explainer + Practice Unlock) */}
        {mode === 'create' && createStep === 'profile' && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (displayName.trim().length < 2) {
                setMsg({ kind: 'err', text: 'Display name must be at least 2 characters.' });
                return;
              }
              setCreateStep('passphrase');
            }}
            className="glass-panel p-5 space-y-3.5 text-xs"
          >
            <h1 className="text-base font-semibold flex items-center gap-2"><HardDrive size={16} /> Create device-local account</h1>
            <p style={{ color: 'var(--text-muted)' }}>Local owner roles stay strictly on this device and grant zero permissions on any server.</p>
            <label className="block space-y-1">
              <span>Display name</span>
              <input required value={displayName} onChange={(e) => setDisplayName(e.target.value)} className="w-full border px-3 py-2" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }} />
            </label>
            <label className="block space-y-1">
              <span>Email (optional)</span>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full border px-3 py-2" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }} />
            </label>
            <label className="block space-y-1">
              <span>Optional: wipe local records after N failed unlocks (blank = disabled)</span>
              <input type="number" min={3} max={20} value={wipeAfter} onChange={(e) => setWipeAfter(e.target.value)} placeholder="Disabled by default" className="w-full border px-3 py-2 tabular-data" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }} />
            </label>
            <div className="flex gap-2 pt-1">
              <button type="submit" disabled={busy} className="px-4 py-2 font-semibold" style={{ background: 'var(--action-primary)', color: 'var(--action-primary-fg)', borderRadius: 'var(--card-radius)' }}>
                Next: Understand &amp; choose passphrase
              </button>
              <button type="button" onClick={() => setMode('list')} className="px-4 py-2 border" style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>Cancel</button>
            </div>
          </form>
        )}

        {mode === 'create' && createStep === 'passphrase' && (
          <PassphraseExplainer
            onPassphraseReady={(pw, remind) => void handleCreateWithPassphrase(pw, remind)}
            onCancel={() => setCreateStep('profile')}
          />
        )}

        {/* ONE-TIME RECOVERY TOKEN (mandatory confirmation) */}
        {mode === 'recovery' && (
          <RecoveryTokenStep
            token={recoveryKeyOnce}
            accountLabel={selected?.displayName || 'Local Profile'}
            submitLabel="Continue to Local Vault"
            onConfirmed={() => {
              setRecoveryKeyOnce('');
              setMode('unlocked');
            }}
          />
        )}

        {/* FORGOT PASSPHRASE (re-wrap DEK via Recovery Token) */}
        {mode === 'forgot' && selected && (
          <form onSubmit={handleForgotRewrap} className="glass-panel p-5 space-y-3.5 text-xs">
            <h1 className="text-base font-semibold flex items-center gap-2"><KeyRound size={16} /> Forgot passphrase? Reset with Recovery Token</h1>
            <p style={{ color: 'var(--text-muted)' }}>
              Enter your saved Recovery Token and choose a new passphrase. We re-lock your existing data key safely without losing any records, and give you a brand-new Recovery Token.
            </p>
            <label className="block space-y-1">
              <span>Recovery Token (paste allowed)</span>
              <input
                type="text"
                required
                autoComplete="off"
                value={forgotToken}
                onChange={(e) => setForgotToken(e.target.value)}
                placeholder="Paste your saved Recovery Token"
                className="w-full border px-3 py-2 font-mono uppercase"
                style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}
              />
              {selected.recoveryScheme === 'hkdf-token-v1' && forgotToken.trim() && (
                <span className="text-[11px] block" style={{ color: validateRecoveryTokenChecksum(forgotToken).valid ? 'var(--status-success)' : 'var(--status-warning)' }}>
                  {validateRecoveryTokenChecksum(forgotToken).valid ? 'Check characters match.' : validateRecoveryTokenChecksum(forgotToken).error}
                </span>
              )}
            </label>
            <label className="block space-y-1">
              <span>New passphrase (12+ characters)</span>
              <input
                type="password"
                required
                minLength={12}
                autoComplete="new-password"
                value={forgotNewPass}
                onChange={(e) => setForgotNewPass(e.target.value)}
                className="w-full border px-3 py-2"
                style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={busy} className="px-4 py-2 font-semibold disabled:opacity-50" style={{ background: 'var(--action-primary)', color: 'var(--action-primary-fg)', borderRadius: 'var(--card-radius)' }}>
                {busy ? 'Re-wrapping key...' : 'Reset Passphrase'}
              </button>
              <button type="button" onClick={() => setMode('unrecoverable')} className="px-3 py-2 border" style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
                I don&apos;t have a Recovery Token
              </button>
              <button type="button" onClick={() => setMode('list')} className="px-3 py-2 border" style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
                Cancel
              </button>
            </div>
          </form>
        )}

        {/* UNRECOVERABLE SCREEN (honest options) */}
        {mode === 'unrecoverable' && selected && (
          <section className="glass-panel p-5 space-y-4 text-xs">
            <h1 className="text-base font-semibold" style={{ color: 'var(--status-danger)' }}>Your local data cannot be recovered</h1>
            <p style={{ color: 'var(--text-muted)' }}>
              Without either your passphrase or your Recovery Token, nobody — including us — can decrypt &quot;{selected.displayName}&quot;.
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setMode('list')} className="px-3 py-1.5 border font-medium" style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
                Retry unlocking
              </button>
              <button type="button" onClick={() => setMode('list')} className="px-3 py-1.5 border font-medium" style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
                Restore encrypted backup
              </button>
            </div>
            <div className="pt-3 border-t space-y-2" style={{ borderColor: 'var(--border-hairline)' }}>
              <label className="block space-y-1">
                <span>To erase this profile from this device permanently, type <strong>ERASE</strong>:</span>
                <input value={eraseConfirmText} onChange={(e) => setEraseConfirmText(e.target.value)} className="w-full border px-3 py-1.5 font-mono uppercase" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--status-danger)', borderRadius: 'var(--card-radius)' }} />
              </label>
              <button type="button" disabled={eraseConfirmText.trim().toUpperCase() !== 'ERASE'} onClick={handleEraseSelected} className="px-3 py-1.5 font-semibold disabled:opacity-40" style={{ background: 'var(--status-danger)', color: 'var(--action-primary-fg)', borderRadius: 'var(--card-radius)' }}>
                Erase Profile
              </button>
            </div>
          </section>
        )}

        {/* PROFILE SWITCHER & UNLOCK */}
        {mode === 'list' && (
          <div className="space-y-4">
            {profiles.length === 0 ? (
              <section className="glass-panel p-6 text-center space-y-3 text-xs">
                <HardDrive className="mx-auto" size={24} style={{ color: 'var(--action-primary)' }} />
                <p>No local profiles on this device yet.</p>
                <button type="button" onClick={() => setMode('create')} className="px-4 py-2 font-semibold" style={{ background: 'var(--action-primary)', color: 'var(--action-primary-fg)', borderRadius: 'var(--card-radius)' }}>
                  Create Your First Local Profile
                </button>
              </section>
            ) : (
              <section className="glass-panel p-5 space-y-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2">
                    <span style={{ color: 'var(--text-muted)' }}>Profile:</span>
                    <select value={selected?.profileId || ''} onChange={(e) => setSelectedId(e.target.value)} className="border px-2.5 py-1.5" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
                      {profiles.map((p) => <option key={p.profileId} value={p.profileId}>{p.displayName} ({p.records.length} encrypted records)</option>)}
                    </select>
                  </label>
                  <button type="button" onClick={handleDownloadArchive} className="inline-flex items-center gap-1.5 px-3 py-1.5 border" style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
                    <Download size={12} /> Export Archive
                  </button>
                </div>

                <form onSubmit={handleUnlock} className="space-y-3">
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setUnlockMethod('passphrase')} className="px-3 py-1 border text-[11px] font-semibold" style={{ borderRadius: 'var(--card-radius)', borderColor: unlockMethod === 'passphrase' ? 'var(--action-primary)' : 'var(--border-hairline)' }}>Passphrase</button>
                    <button type="button" onClick={() => setUnlockMethod('recovery')} className="px-3 py-1 border text-[11px] font-semibold" style={{ borderRadius: 'var(--card-radius)', borderColor: unlockMethod === 'recovery' ? 'var(--action-primary)' : 'var(--border-hairline)' }}>Recovery Key</button>
                  </div>
                  <input
                    type={unlockMethod === 'passphrase' ? 'password' : 'text'}
                    required
                    value={unlockSecret}
                    onChange={(e) => setUnlockSecret(e.target.value)}
                    placeholder={unlockMethod === 'passphrase' ? 'Enter vault passphrase' : 'Paste recovery key'}
                    className="w-full border px-3 py-2 font-mono"
                    style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}
                  />
                  <div className="flex flex-wrap items-center gap-3">
                    <button type="submit" disabled={busy} className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold" style={{ background: 'var(--action-primary)', color: 'var(--action-primary-fg)', borderRadius: 'var(--card-radius)' }}>
                      <Unlock size={14} /> {busy ? 'Unlocking...' : 'Unlock Profile'}
                    </button>
                    <button type="button" onClick={() => setMode('forgot')} className="underline text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      Forgot passphrase?
                    </button>
                  </div>
                </form>
              </section>
            )}

            <section className="glass-panel p-4 space-y-2 text-xs">
              <div className="font-semibold flex items-center gap-1.5"><Upload size={14} /> Import Encrypted Profile Archive</div>
              <textarea rows={3} value={importText} onChange={(e) => setImportText(e.target.value)} placeholder="Paste thittam-local-profile-*.json contents" className="w-full border px-3 py-2 font-mono text-[11px]" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }} />
              <button type="button" onClick={handleImportArchive} className="px-3 py-1.5 border font-semibold" style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>Import Archive</button>
            </section>
          </div>
        )}

        {/* UNLOCKED VAULT + MIGRATE TO SERVER */}
        {mode === 'unlocked' && selected && (
          <div className="space-y-4 text-xs">
            <section className="glass-panel p-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-semibold">{selected.displayName} <span className="font-mono text-[10px]" style={{ color: 'var(--action-primary)' }}>LOCAL_OWNER</span></div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>{records.length} encrypted record(s) · UUIDv7 IDs</div>
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={handleDownloadArchive} className="inline-flex items-center gap-1 px-2.5 py-1.5 border" style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}><Download size={12} /> Backup</button>
                <button type="button" onClick={() => lockVault('Vault locked and key zeroed from memory.')} className="inline-flex items-center gap-1 px-2.5 py-1.5 border font-semibold" style={{ borderColor: 'var(--border-strong)', borderRadius: 'var(--card-radius)' }}><Lock size={12} /> Lock</button>
              </div>
            </section>

            <form onSubmit={handleAddRecord} className="glass-panel p-4 flex flex-wrap gap-2">
              <select value={newKind} onChange={(e) => setNewKind(e.target.value as LocalRecord['kind'])} className="border px-2 py-1.5" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
                <option value="project">Project</option>
                <option value="task">Task</option>
                <option value="note">Note</option>
              </select>
              <input value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="Add encrypted local record..." className="flex-1 min-w-[180px] border px-3 py-1.5" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }} />
              <button type="submit" className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold" style={{ background: 'var(--action-primary)', color: 'var(--action-primary-fg)', borderRadius: 'var(--card-radius)' }}><Plus size={12} /> Save Encrypted</button>
            </form>

            <section className="glass-panel p-4 space-y-2">
              <h2 className="font-semibold uppercase tracking-wider text-[11px]" style={{ color: 'var(--text-muted)' }}>Decrypted Records (In-Memory Only)</h2>
              {records.length === 0 ? <p style={{ color: 'var(--text-faint)' }}>No local records yet.</p> : (
                <ul className="space-y-1.5">
                  {records.map((r) => (
                    <li key={r.id} className="p-2 border flex justify-between gap-2" style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
                      <span><span className="font-mono uppercase text-[10px] mr-2" style={{ color: 'var(--action-primary)' }}>{r.kind}</span>{r.title}</span>
                      <span className="font-mono text-[10px]" style={{ color: 'var(--text-faint)' }}>{r.id.slice(0, 13)}…</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="glass-panel p-4 space-y-3">
              <h2 className="font-semibold flex items-center gap-1.5"><Server size={14} /> Connect Your Backend & Migrate Local Data</h2>
              <p style={{ color: 'var(--text-muted)' }}>Sign in on your self-hosted backend first. Local roles never grant server admin privileges; your encrypted local copy is kept intact.</p>
              <div className="flex flex-wrap gap-2">
                <input value={backendUrl} onChange={(e) => setBackendUrl(e.target.value)} placeholder="https://pm.company.com (or http://localhost:3000)" className="flex-1 min-w-[220px] border px-3 py-1.5 font-mono" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }} />
                <button type="button" onClick={() => void handleMigrationDryRun()} className="px-3 py-1.5 border font-semibold" style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>Dry-Run Preview</button>
              </div>
              {dryRunResult && (
                <div className="p-3 border space-y-2 tabular-data" style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
                  <div>Total: <strong>{dryRunResult.total}</strong> · Projects: {dryRunResult.byKind.project || 0} · Tasks: {dryRunResult.byKind.task || 0} · Notes: {dryRunResult.byKind.note || 0}</div>
                  <div className="font-mono text-[10px]" style={{ color: 'var(--text-faint)' }}>SHA-256: {dryRunResult.checksum.slice(0, 24)}…</div>
                  <button type="button" disabled={busy} onClick={() => void handleMigrateNow()} className="px-3.5 py-1.5 font-semibold" style={{ background: 'var(--action-primary)', color: 'var(--action-primary-fg)', borderRadius: 'var(--card-radius)' }}>
                    {busy ? 'Migrating chunks...' : 'Migrate Local Data (Resumable)'}
                  </button>
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
