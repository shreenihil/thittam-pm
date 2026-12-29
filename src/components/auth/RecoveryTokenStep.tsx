'use client';

import React, { useState } from 'react';
import { Copy, Download, Printer, ShieldAlert, CheckCircle2, KeyRound } from 'lucide-react';
import { copyTextSafely } from '@/lib/compat';
import { getRecoveryTokenLastGroup } from '@/lib/registration/recoveryToken';

interface RecoveryTokenStepProps {
  token: string;
  accountLabel?: string;
  title?: string;
  submitLabel?: string;
  onConfirmed: () => void;
}

export function RecoveryTokenStep({
  token,
  accountLabel = 'your account',
  title = 'Save your Recovery Token',
  submitLabel = 'Continue',
  onConfirmed,
}: RecoveryTokenStepProps) {
  const lastGroup = getRecoveryTokenLastGroup(token);
  const [typedLastGroup, setTypedLastGroup] = useState('');
  const [savedChecked, setSavedChecked] = useState(false);
  const [copiedNotice, setCopiedNotice] = useState('');

  const groupMatches = typedLastGroup.trim().toUpperCase() === lastGroup.toUpperCase() && lastGroup.length > 0;
  const canProceed = groupMatches && savedChecked;

  const handleCopy = async () => {
    const ok = await copyTextSafely(token);
    if (ok) {
      setCopiedNotice('Copied. Clears from clipboard in 60s where supported — paste it into a safe place now.');
      window.setTimeout(() => {
        if (navigator.clipboard?.writeText) {
          navigator.clipboard.writeText('').catch(() => {});
        }
        setCopiedNotice('');
      }, 60_000);
    } else {
      setCopiedNotice('Copy was blocked by this browser. Please write the token down or download the .txt file.');
    }
  };

  const handleDownload = () => {
    const content = [
      'THITTAM PM — RECOVERY TOKEN',
      `Account: ${accountLabel}`,
      `Generated: ${new Date().toISOString()}`,
      '',
      token,
      '',
      'IMPORTANT:',
      '- This is your account spare key. Keep it private.',
      '- Anyone who has this token can reset your password.',
      '- Store it in a password manager or print it and keep it somewhere safe.',
      '- Do NOT share it in email, chat, or shared cloud notes.',
      '',
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'thittam-recovery-token.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrint = () => {
    if (typeof window !== 'undefined') window.print();
  };

  return (
    <section
      className="glass-panel p-5 space-y-4 text-xs"
      style={{ background: 'var(--surface-panel)', color: 'var(--text-primary)' }}
    >
      <div className="space-y-1.5">
        <h2 className="text-base font-semibold flex items-center gap-2">
          <KeyRound size={16} style={{ color: 'var(--action-primary)' }} />
          {title}
        </h2>
        <p style={{ color: 'var(--text-secondary)' }}>
          This is your account&apos;s spare key. If you forget your password, this is the only way back in. Anyone who has it can reset your password, so keep it private.
        </p>
      </div>

      <div
        className="p-3.5 border font-mono text-sm leading-relaxed break-all select-all"
        style={{
          background: 'var(--surface-canvas)',
          borderColor: 'var(--border-strong)',
          borderRadius: 'var(--card-radius)',
        }}
        data-testid="recovery-token-value"
      >
        {token}
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1.5 px-3 py-2 border font-medium"
          style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}
        >
          <Copy size={13} /> Copy
        </button>
        <button
          type="button"
          onClick={handleDownload}
          className="inline-flex items-center gap-1.5 px-3 py-2 border font-medium"
          style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}
        >
          <Download size={13} /> Download .txt
        </button>
        <button
          type="button"
          onClick={handlePrint}
          className="inline-flex items-center gap-1.5 px-3 py-2 border font-medium"
          style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}
        >
          <Printer size={13} /> Print
        </button>
      </div>

      {copiedNotice && (
        <div role="status" aria-live="polite" className="text-[11px] flex items-center gap-1.5" style={{ color: 'var(--status-success)' }}>
          <CheckCircle2 size={13} />
          <span>{copiedNotice}</span>
        </div>
      )}

      <div
        className="p-3 border space-y-1.5"
        style={{
          background: 'var(--surface-canvas)',
          borderColor: 'var(--border-hairline)',
          borderRadius: 'var(--card-radius)',
        }}
      >
        <div className="font-semibold flex items-center gap-1.5" style={{ color: 'var(--status-warning)' }}>
          <ShieldAlert size={13} /> Where to keep it
        </div>
        <ul className="list-disc pl-5 space-y-1" style={{ color: 'var(--text-muted)' }}>
          <li>Save it in a password manager (like Bitwarden or 1Password).</li>
          <li>Print a copy and keep it in a safe, locked place at home.</li>
          <li>Never send it by email, chat, or save it in shared cloud notes.</li>
        </ul>
      </div>

      <div className="space-y-3 pt-1 border-t" style={{ borderColor: 'var(--border-hairline)' }}>
        <label className="block space-y-1">
          <span className="font-medium">Confirm you saved it: type the last group of characters</span>
          <input
            type="text"
            autoComplete="off"
            value={typedLastGroup}
            onChange={(e) => setTypedLastGroup(e.target.value)}
            placeholder="Last group (after the final dash)"
            className="w-full border px-3 py-2 font-mono uppercase"
            style={{
              background: 'var(--surface-canvas)',
              borderColor: typedLastGroup ? (groupMatches ? 'var(--status-success)' : 'var(--status-danger)') : 'var(--border-hairline)',
              borderRadius: 'var(--card-radius)',
            }}
          />
          {typedLastGroup && !groupMatches && (
            <span className="text-[11px] block" style={{ color: 'var(--status-danger)' }}>
              That does not match the last group yet. Check the final characters after the last dash.
            </span>
          )}
          {groupMatches && (
            <span className="text-[11px] flex items-center gap-1" style={{ color: 'var(--status-success)' }}>
              <CheckCircle2 size={12} /> Matched!
            </span>
          )}
        </label>

        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={savedChecked}
            onChange={(e) => setSavedChecked(e.target.checked)}
          />
          <span>I saved it in a safe place and know it will not be shown again automatically.</span>
        </label>

        <button
          type="button"
          disabled={!canProceed}
          onClick={onConfirmed}
          className="px-4 py-2 font-semibold disabled:opacity-40 disabled:cursor-not-allowed"
          style={{
            background: 'var(--action-primary)',
            color: 'var(--action-primary-fg)',
            borderRadius: 'var(--card-radius)',
          }}
        >
          {submitLabel}
        </button>
      </div>
    </section>
  );
}
