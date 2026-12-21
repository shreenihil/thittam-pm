'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertCircle, CheckCircle2, Shield, HardDrive } from 'lucide-react';
import { PasswordStrengthMeter } from '@/components/auth/PasswordStrengthMeter';
import { createAndSaveLocalVault } from '@/lib/registration/localOnlyVault';

function SignupContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isLocalDefault = searchParams.get('mode') === 'local';

  const [mode, setMode] = useState<'backend' | 'local'>(isLocalDefault ? 'local' : 'backend');
  const [regMode, setRegMode] = useState<'invite-only' | 'allowlist' | 'open'>('invite-only');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [inviteToken, setInviteToken] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (mode === 'local') return;
    fetch('/api/auth/registration-config', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        if (d?.needsSetup) {
          router.replace('/setup');
          return;
        }
        if (d?.registrationMode) setRegMode(d.registrationMode);
      })
      .catch(() => {});
  }, [mode, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!termsAccepted || !privacyAccepted) {
      setError('You must accept the Terms of Service and Privacy Policy.');
      return;
    }
    if (password.length < 12) {
      setError('Password must be at least 12 characters long.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'local') {
        const now = new Date().toISOString();
        await createAndSaveLocalVault(
          { name: name.trim(), email: email.trim().toLowerCase(), createdAt: now, termsAcceptedAt: now, privacyAcceptedAt: now },
          password
        );
        setSuccess('Encrypted local-only profile vault created in this browser (AES-256-GCM, zero network calls).');
        return;
      }

      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          email,
          password,
          inviteToken: inviteToken.trim() || undefined,
          termsAccepted,
          privacyAccepted,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || data.message || 'Registration failed.');
        return;
      }
      if (data.status === 'PENDING_APPROVAL') {
        router.push('/pending-approval');
        return;
      }
      setSuccess(data.message || 'Please check your inbox for a verification link.');
    } catch {
      setError('Unable to complete registration. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0b0c0e] bg-mesh-dark flex items-center justify-center p-4">
      <div className="w-full max-w-md glass-panel rounded-2xl p-8 border border-white/10 space-y-5">
        <div className="text-center space-y-1">
          <h1 className="text-2xl font-extrabold text-white">Create Account</h1>
          <p className="text-xs text-gray-400">
            {mode === 'local' ? 'Offline AES-256-GCM encrypted browser profile' : `Workspace mode: ${regMode}`}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#0e1014] border border-white/10 text-xs">
          <button type="button" onClick={() => setMode('backend')} className={`py-1.5 rounded-lg font-semibold flex items-center justify-center gap-1.5 ${mode === 'backend' ? 'bg-[#5e6ad2] text-white' : 'text-gray-400'}`}>
            <Shield size={13} /> Workspace
          </button>
          <button type="button" onClick={() => setMode('local')} className={`py-1.5 rounded-lg font-semibold flex items-center justify-center gap-1.5 ${mode === 'local' ? 'bg-[#5e6ad2] text-white' : 'text-gray-400'}`}>
            <HardDrive size={13} /> Local Vault
          </button>
        </div>

        <div aria-live="polite" className="space-y-2">
          {error && (
            <div role="alert" className="p-3 bg-red-500/10 border border-red-500/30 rounded-xl flex items-center gap-2 text-xs text-red-300">
              <AlertCircle size={15} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}
          {success && (
            <div role="status" className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl flex items-center gap-2 text-xs text-emerald-200">
              <CheckCircle2 size={15} className="shrink-0" />
              <span>{success}</span>
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label htmlFor="su-name" className="text-xs font-semibold text-gray-300 block mb-1">Full Name</label>
            <input id="su-name" type="text" required value={name} onChange={(e) => setName(e.target.value)} className="w-full bg-[#0c0d10] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-gray-100 focus:outline-none focus:border-[#5e6ad2]" />
          </div>

          <div>
            <label htmlFor="su-email" className="text-xs font-semibold text-gray-300 block mb-1">Email Address</label>
            <input id="su-email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full bg-[#0c0d10] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-gray-100 focus:outline-none focus:border-[#5e6ad2]" />
          </div>

          {mode === 'backend' && regMode === 'invite-only' && (
            <div>
              <label htmlFor="su-invite" className="text-xs font-semibold text-gray-300 block mb-1">Invite Token</label>
              <input id="su-invite" type="text" required value={inviteToken} onChange={(e) => setInviteToken(e.target.value)} placeholder="Paste your single-use invite token" className="w-full bg-[#0c0d10] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs font-mono text-gray-100 focus:outline-none focus:border-[#5e6ad2]" />
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="su-password" className="text-xs font-semibold text-gray-300 block">
              {mode === 'local' ? 'Vault Passphrase' : 'Password'}
            </label>
            <input id="su-password" type="password" required minLength={12} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full bg-[#0c0d10] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-gray-100 focus:outline-none focus:border-[#5e6ad2]" />
            <PasswordStrengthMeter password={password} />
          </div>

          <div className="space-y-2 text-[11px] text-gray-300">
            <label className="flex items-start gap-2 cursor-pointer">
              <input type="checkbox" checked={termsAccepted} onChange={(e) => setTermsAccepted(e.target.checked)} className="mt-0.5 accent-[#5e6ad2]" />
              <span>I accept the Terms of Service.</span>
            </label>
            <label className="flex items-start gap-2 cursor-pointer">
              <input type="checkbox" checked={privacyAccepted} onChange={(e) => setPrivacyAccepted(e.target.checked)} className="mt-0.5 accent-[#5e6ad2]" />
              <span>I acknowledge the Privacy Policy.</span>
            </label>
          </div>

          <button type="submit" disabled={loading} className="w-full py-2.5 bg-[#5e6ad2] hover:bg-[#4e5ac0] text-white text-xs font-bold rounded-xl disabled:opacity-50">
            {loading ? 'Processing...' : mode === 'local' ? 'Create Encrypted Local Vault' : 'Create Account'}
          </button>
        </form>

        <div className="text-center text-xs text-gray-400">
          Already have an account?{' '}
          <Link href="/login" className="text-indigo-300 hover:underline font-semibold">Sign in</Link>
        </div>
      </div>
    </div>
  );
}

export default function SignupPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#0b0c0e]" />}>
      <SignupContent />
    </Suspense>
  );
}
