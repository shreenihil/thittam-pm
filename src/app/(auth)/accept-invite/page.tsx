'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { AlertCircle, CheckCircle2, Mail } from 'lucide-react';
import { PasswordStrengthMeter } from '@/components/auth/PasswordStrengthMeter';

function AcceptInviteContent() {
  const searchParams = useSearchParams();
  const [token, setToken] = useState(searchParams.get('token') || '');
  const [email, setEmail] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!token || token.length < 16) return;
    fetch(`/api/auth/consume-invite?token=${encodeURIComponent(token)}`, { cache: 'no-store' })
      .then(async (r) => ({ ok: r.ok, d: await r.json() }))
      .then(({ ok, d }) => {
        if (ok && d.valid) {
          setEmail(d.email);
          setError('');
        } else {
          setEmail(null);
          setError(d.error || 'Invalid or expired invite token.');
        }
      })
      .catch(() => {});
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/consume-invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, name, password, termsAccepted, privacyAccepted }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || data.message || 'Unable to accept invite.');
        return;
      }
      setSuccess(data.message || 'Account created. Please verify your email.');
    } catch {
      setError('Unexpected error accepting invite.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0b0c0e] bg-mesh-dark flex items-center justify-center p-4">
      <div className="w-full max-w-md glass-panel rounded-2xl p-8 border border-white/10 space-y-5">
        <div className="text-center space-y-1">
          <Mail className="mx-auto text-indigo-400" size={26} />
          <h1 className="text-xl font-extrabold text-white">Accept Invitation</h1>
          <p className="text-xs text-gray-400">
            {email ? `Inviting ${email}` : 'Enter your single-use invite token to create your account.'}
          </p>
        </div>

        <div aria-live="polite" className="space-y-2">
          {error && <div role="alert" className="p-3 bg-red-500/10 border border-red-500/30 rounded-xl flex items-center gap-2 text-xs text-red-300"><AlertCircle size={15} /><span>{error}</span></div>}
          {success && <div role="status" className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl flex items-center gap-2 text-xs text-emerald-200"><CheckCircle2 size={15} /><span>{success}</span></div>}
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label htmlFor="inv-token" className="text-xs font-semibold text-gray-300 block mb-1">Invite Token</label>
            <input id="inv-token" type="text" required value={token} onChange={(e) => setToken(e.target.value)} className="w-full bg-[#0c0d10] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs font-mono text-gray-100" />
          </div>
          <div>
            <label htmlFor="inv-name" className="text-xs font-semibold text-gray-300 block mb-1">Full Name</label>
            <input id="inv-name" type="text" required value={name} onChange={(e) => setName(e.target.value)} className="w-full bg-[#0c0d10] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-gray-100" />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="inv-pw" className="text-xs font-semibold text-gray-300 block">Password</label>
            <input id="inv-pw" type="password" required minLength={12} value={password} onChange={(e) => setPassword(e.target.value)} className="w-full bg-[#0c0d10] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-gray-100" />
            <PasswordStrengthMeter password={password} />
          </div>
          <label className="flex items-start gap-2 text-[11px] text-gray-300">
            <input type="checkbox" checked={termsAccepted} onChange={(e) => setTermsAccepted(e.target.checked)} className="mt-0.5 accent-[#5e6ad2]" />
            <span>I accept the Terms of Service.</span>
          </label>
          <label className="flex items-start gap-2 text-[11px] text-gray-300">
            <input type="checkbox" checked={privacyAccepted} onChange={(e) => setPrivacyAccepted(e.target.checked)} className="mt-0.5 accent-[#5e6ad2]" />
            <span>I acknowledge the Privacy Policy.</span>
          </label>
          <button type="submit" disabled={loading} className="w-full py-2.5 bg-[#5e6ad2] hover:bg-[#4e5ac0] text-white text-xs font-bold rounded-xl disabled:opacity-50">
            {loading ? 'Activating...' : 'Accept Invite & Create Account'}
          </button>
        </form>

        <div className="text-center text-xs text-gray-400">
          <Link href="/login" className="text-indigo-300 hover:underline font-semibold">Back to Sign In</Link>
        </div>
      </div>
    </div>
  );
}

export default function AcceptInvitePage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#0b0c0e]" />}>
      <AcceptInviteContent />
    </Suspense>
  );
}
