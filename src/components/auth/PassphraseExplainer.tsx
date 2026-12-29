'use client';

import React, { useState } from 'react';
import { Eye, EyeOff, RefreshCw, ShieldCheck, Lock, CheckCircle2, HelpCircle } from 'lucide-react';
import { PasswordStrengthMeter } from '@/components/auth/PasswordStrengthMeter';
import { generatePassphraseSuggestion } from '@/lib/registration/recoveryToken';

interface PassphraseExplainerProps {
  onPassphraseReady: (passphrase: string, remindIn7Days: boolean) => void;
  onCancel?: () => void;
}

export function PassphraseExplainer({ onPassphraseReady, onCancel }: PassphraseExplainerProps) {
  const [stage, setStage] = useState<'explain' | 'choose' | 'practice'>('explain');
  const [passphrase, setPassphrase] = useState('');
  const [confirmPassphrase, setConfirmPassphrase] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [practiceInput, setPracticeInput] = useState('');
  const [practiceError, setPracticeError] = useState('');
  const [remind7Days, setRemind7Days] = useState(true);
  const [suggestion, setSuggestion] = useState(() => generatePassphraseSuggestion(4));

  const validChoice = passphrase.length >= 12 && passphrase === confirmPassphrase;

  const handlePracticeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (practiceInput !== passphrase) {
      setPracticeError('That did not match the passphrase you chose. Try again carefully.');
      return;
    }
    setPracticeError('');
    onPassphraseReady(passphrase, remind7Days);
  };

  if (stage === 'explain') {
    return (
      <section className="glass-panel p-5 space-y-4 text-xs">
        <div className="flex items-center gap-2">
          <HelpCircle size={16} style={{ color: 'var(--action-primary)' }} />
          <h2 className="text-base font-semibold">Before you pick a vault passphrase</h2>
        </div>

        <ol className="space-y-3">
          <li className="p-3 border space-y-1" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
            <div className="font-semibold">1. What it is</div>
            <p style={{ color: 'var(--text-muted)' }}>A passphrase locks your data on this device. It never leaves your device.</p>
          </li>
          <li className="p-3 border space-y-1" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
            <div className="font-semibold">2. Why it matters</div>
            <p style={{ color: 'var(--text-muted)' }}>We can&apos;t reset it. If you lose it AND your Recovery Token, your data is gone for good.</p>
          </li>
          <li className="p-3 border space-y-1" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
            <div className="font-semibold">3. How to make one you&apos;ll remember</div>
            <p style={{ color: 'var(--text-muted)' }}>
              Use 4–5 everyday words or a personal sentence (at least 12 characters). Do not reuse your login password. Save it in a password manager or write it down at home.
            </p>
            <div className="pt-1 flex flex-wrap items-center gap-2">
              <span className="font-mono px-2 py-1 border" style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
                {suggestion}
              </span>
              <button
                type="button"
                onClick={() => setSuggestion(generatePassphraseSuggestion(4))}
                className="inline-flex items-center gap-1 px-2 py-1 border text-[11px]"
                style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}
              >
                <RefreshCw size={11} /> New example
              </button>
            </div>
          </li>
        </ol>

        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            onClick={() => setStage('choose')}
            className="px-4 py-2 font-semibold"
            style={{ background: 'var(--action-primary)', color: 'var(--action-primary-fg)', borderRadius: 'var(--card-radius)' }}
          >
            Got it — choose my passphrase
          </button>
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2 border"
              style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}
            >
              Cancel
            </button>
          )}
        </div>
      </section>
    );
  }

  if (stage === 'choose') {
    return (
      <section className="glass-panel p-5 space-y-4 text-xs">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold flex items-center gap-2">
            <ShieldCheck size={16} style={{ color: 'var(--action-primary)' }} /> Choose your vault passphrase
          </h2>
          <button
            type="button"
            onClick={() => setStage('explain')}
            className="text-[11px] underline"
            style={{ color: 'var(--text-muted)' }}
          >
            What&apos;s this?
          </button>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label htmlFor="vp-input" className="font-medium">Vault passphrase (12+ characters)</label>
            <button
              type="button"
              onClick={() => {
                const next = generatePassphraseSuggestion(4);
                setSuggestion(next);
                setPassphrase(next);
                setConfirmPassphrase(next);
                setShowPass(true);
              }}
              className="inline-flex items-center gap-1 text-[11px] underline"
              style={{ color: 'var(--action-primary)' }}
            >
              <RefreshCw size={11} /> Generate suggestion
            </button>
          </div>
          <div className="relative">
            <input
              id="vp-input"
              type={showPass ? 'text' : 'password'}
              autoComplete="new-password"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              placeholder="e.g. four easy words you know"
              className="w-full border px-3 py-2 pr-10"
              style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}
            />
            <button
              type="button"
              aria-label={showPass ? 'Hide passphrase' : 'Show passphrase'}
              onClick={() => setShowPass((v) => !v)}
              className="absolute right-2.5 top-2 p-0.5"
              style={{ color: 'var(--text-muted)' }}
            >
              {showPass ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
          <PasswordStrengthMeter password={passphrase} />
        </div>

        <label className="block space-y-1">
          <span className="font-medium">Retype passphrase</span>
          <input
            type={showPass ? 'text' : 'password'}
            autoComplete="new-password"
            value={confirmPassphrase}
            onChange={(e) => setConfirmPassphrase(e.target.value)}
            className="w-full border px-3 py-2"
            style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}
          />
          {confirmPassphrase && confirmPassphrase !== passphrase && (
            <span className="text-[11px] block" style={{ color: 'var(--status-danger)' }}>
              Passphrases do not match yet.
            </span>
          )}
        </label>

        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={remind7Days} onChange={(e) => setRemind7Days(e.target.checked)} />
          <span>Remind me in 7 days to practice unlocking so I remember it.</span>
        </label>

        <div className="flex gap-2">
          <button
            type="button"
            disabled={!validChoice}
            onClick={() => {
              setPracticeInput('');
              setPracticeError('');
              setShowPass(false);
              setStage('practice');
            }}
            className="px-4 py-2 font-semibold disabled:opacity-40"
            style={{ background: 'var(--action-primary)', color: 'var(--action-primary-fg)', borderRadius: 'var(--card-radius)' }}
          >
            Next: Practice unlocking
          </button>
          <button
            type="button"
            onClick={() => setStage('explain')}
            className="px-4 py-2 border"
            style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}
          >
            Back
          </button>
        </div>
      </section>
    );
  }

  return (
    <form onSubmit={handlePracticeSubmit} className="glass-panel p-5 space-y-4 text-xs">
      <h2 className="text-base font-semibold flex items-center gap-2">
        <Lock size={16} style={{ color: 'var(--action-primary)' }} /> Practice unlock
      </h2>
      <p style={{ color: 'var(--text-muted)' }}>
        Let&apos;s make sure you can type your passphrase from memory before we lock your vault with it.
      </p>
      <label className="block space-y-1">
        <span className="font-medium">Type your passphrase again to unlock</span>
        <input
          type="password"
          autoComplete="off"
          required
          value={practiceInput}
          onChange={(e) => {
            setPracticeInput(e.target.value);
            setPracticeError('');
          }}
          className="w-full border px-3 py-2"
          style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}
        />
      </label>
      {practiceError && (
        <div role="alert" aria-live="polite" className="text-[11px]" style={{ color: 'var(--status-danger)' }}>
          {practiceError}
        </div>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold"
          style={{ background: 'var(--action-primary)', color: 'var(--action-primary-fg)', borderRadius: 'var(--card-radius)' }}
        >
          <CheckCircle2 size={14} /> Confirm &amp; continue
        </button>
        <button
          type="button"
          onClick={() => setStage('choose')}
          className="px-4 py-2 border"
          style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}
        >
          Change passphrase
        </button>
      </div>
    </form>
  );
}
