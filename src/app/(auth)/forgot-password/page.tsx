'use client';

import React, { useState, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { KeyRound, AlertCircle, CheckCircle2, ArrowLeft } from 'lucide-react';
import { BrandMark } from '@/components/ui/BrandMark';
import { PasswordStrengthMeter } from '@/components/auth/PasswordStrengthMeter';
import { RecoveryTokenStep } from '@/components/auth/RecoveryTokenStep';
import {
  deriveServerVerifier,
  generateRecoveryToken,
  validateRecoveryTokenChecksum,
} from '@/lib/registration/recoveryToken';

function ForgotPasswordForm() {
  const router = useRouter();
  const params = useSearchParams();
  const emailResetToken = params.get('emailToken') || '';

  const [email, setEmail] = useState('');
  const [recoveryToken, setRecoveryToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const [issuedNewToken, setIssuedNewToken] = useState('');

  const checksum = recoveryToken.trim() ? validateRecoveryTokenChecksum(recoveryToken) : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');

    if (!checksum?.valid) {
      setError(checksum?.error || 'Please enter a valid Recovery Token.');
      return;
    }
    if (newPassword.length < 12) {
      setError('New password must be at least 12 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setBusy(true);
    try {
      // HKDF key separation in the browser: only server verifiers travel over the wire.
      const verifierHex = await deriveServerVerifier(checksum.normalized);
      const freshToken = generateRecoveryToken();
      const newVerifierHex = await deriveServerVerifier(freshToken);

      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          verifierHex,
          newPassword,
          newVerifierHex,
          emailResetToken: emailResetToken || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.status === 202 && data.needsEmailConfirmation) {
        setInfo(data.message || 'Check your email for a one-time confirmation link.');
        return;
      }
      if (!res.ok) {
        setError(data.error || 'Could not reset password. Double-check your email and Recovery Token.');
        return;
      }

      setIssuedNewToken(freshToken);
      setRecoveryToken('');
      setNewPassword('');
      setConfirmPassword('');
      setInfo('Password updated and all older signed-in devices were logged out.');
    } catch {
      setError('Could not reach the server. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-dvh-safe flex flex-col items-center justify-center p-4" style={{ background: 'var(--surface-canvas)', color: 'var(--text-primary)' }}>
      <div className="w-full max-w-lg space-y-4">
        <div className="flex items-center justify-between">
          <BrandMark name="Thittam" size={26} />
          <Link href="/login" className="inline-flex items-center gap-1 text-xs hover:underline" style={{ color: 'var(--text-muted)' }}>
            <ArrowLeft size={13} /> Back to Sign In
          </Link>
        </div>

        {issuedNewToken ? (
          <div className="space-y-3">
            <div role="status" aria-live="polite" className="p-3 border text-xs flex items-center gap-2" style={{ borderRadius: 'var(--card-radius)', borderColor: 'var(--status-success)' }}>
              <CheckCircle2 size={15} />
              <span>Your password was reset and your old Recovery Token stopped working. Save this new one now.</span>
            </div>
            <RecoveryTokenStep
              token={issuedNewToken}
              accountLabel={email || 'your account'}
              title="Save your NEW Recovery Token"
              submitLabel="Go to Sign In"
              onConfirmed={() => {
                setIssuedNewToken('');
                router.push('/login');
              }}
            />
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="glass-panel p-6 space-y-4 text-xs">
            <div className="space-y-1">
              <h1 className="text-base font-semibold flex items-center gap-2">
                <KeyRound size={16} style={{ color: 'var(--action-primary)' }} /> Reset your password
              </h1>
              <p style={{ color: 'var(--text-muted)' }}>
                Enter your account email and the Recovery Token you saved when you set up your account. Your old token is replaced automatically once reset succeeds.
              </p>
            </div>

            {error && (
              <div role="alert" aria-live="polite" className="p-3 border flex items-start gap-2" style={{ borderRadius: 'var(--card-radius)', borderColor: 'var(--status-danger)', color: 'var(--status-danger)' }}>
                <AlertCircle size={15} className="shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {info && (
              <div role="status" aria-live="polite" className="p-3 border flex items-start gap-2" style={{ borderRadius: 'var(--card-radius)', borderColor: 'var(--status-success)' }}>
                <CheckCircle2 size={15} className="shrink-0 mt-0.5" />
                <span>{info}</span>
              </div>
            )}

            <label className="block space-y-1">
              <span className="font-medium">Account email</span>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="w-full border px-3 py-2"
                style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}
              />
            </label>

            <label className="block space-y-1">
              <span className="font-medium">Recovery Token (paste allowed)</span>
              <input
                type="text"
                required
                autoComplete="off"
                spellCheck={false}
                value={recoveryToken}
                onChange={(e) => setRecoveryToken(e.target.value)}
                placeholder="XXXX-XXXX-XXXX-..."
                className="w-full border px-3 py-2 font-mono uppercase"
                style={{
                  background: 'var(--surface-canvas)',
                  borderColor: checksum ? (checksum.valid ? 'var(--status-success)' : 'var(--status-warning)') : 'var(--border-hairline)',
                  borderRadius: 'var(--card-radius)',
                }}
              />
              {checksum && (
                <span className="text-[11px] block" style={{ color: checksum.valid ? 'var(--status-success)' : 'var(--status-warning)' }}>
                  {checksum.valid ? 'Token format and check characters look right.' : checksum.error}
                </span>
              )}
            </label>

            <div className="space-y-1">
              <label htmlFor="fp-new-pw" className="font-medium">New password (12+ characters)</label>
              <input
                id="fp-new-pw"
                type="password"
                required
                minLength={12}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full border px-3 py-2"
                style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}
              />
              <PasswordStrengthMeter password={newPassword} />
            </div>

            <label className="block space-y-1">
              <span className="font-medium">Confirm new password</span>
              <input
                type="password"
                required
                minLength={12}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full border px-3 py-2"
                style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}
              />
            </label>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 font-semibold disabled:opacity-50"
              style={{ background: 'var(--action-primary)', color: 'var(--action-primary-fg)', borderRadius: 'var(--card-radius)' }}
            >
              {busy ? 'Verifying & resetting...' : 'Reset password'}
            </button>

            <p className="text-[11px] pt-2 border-t" style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-faint)' }}>
              Lost your Recovery Token too? Ask your workspace administrator to send you a one-time reset email (admins can never see or set your password). If your organization uses Single Sign-On (SSO), reset your password with your identity provider.
            </p>
          </form>
        )}
      </div>
    </div>
  );
}

export default function ForgotPasswordPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh-safe flex items-center justify-center text-xs">Loading...</div>}>
      <ForgotPasswordForm />
    </Suspense>
  );
}
