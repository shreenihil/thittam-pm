'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get('token') || '';
  const [status, setStatus] = useState<'loading' | 'ok' | 'pending' | 'error'>(token ? 'loading' : 'error');
  const [message, setMessage] = useState(token ? 'Verifying your email...' : 'Missing verification token.');

  useEffect(() => {
    if (!token) return;
    fetch('/api/auth/verify-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    })
      .then(async (r) => ({ ok: r.ok, d: await r.json() }))
      .then(({ ok, d }) => {
        if (!ok) {
          setStatus('error');
          setMessage(d.error || d.message || 'Invalid or expired verification link.');
        } else if (d.approvalStatus === 'PENDING') {
          setStatus('pending');
          setMessage(d.message || 'Email verified! Awaiting admin approval.');
        } else {
          setStatus('ok');
          setMessage(d.message || 'Email verified successfully.');
        }
      })
      .catch(() => {
        setStatus('error');
        setMessage('Verification request failed.');
      });
  }, [token]);

  return (
    <div className="min-h-screen bg-[#0b0c0e] bg-mesh-dark flex items-center justify-center p-4">
      <div className="w-full max-w-md glass-panel rounded-2xl p-8 border border-white/10 text-center space-y-4" aria-live="polite">
        {status === 'loading' && <Loader2 className="mx-auto text-indigo-400 animate-spin" size={28} />}
        {status === 'ok' && <CheckCircle2 className="mx-auto text-emerald-400" size={28} />}
        {status === 'pending' && <CheckCircle2 className="mx-auto text-amber-400" size={28} />}
        {status === 'error' && <AlertCircle className="mx-auto text-red-400" size={28} />}

        <h1 className="text-lg font-extrabold text-white">Email Verification</h1>
        <p className="text-xs text-gray-300">{message}</p>

        <div className="flex items-center justify-center gap-3 pt-2 text-xs">
          <Link href="/login" className="px-4 py-2 rounded-xl bg-[#5e6ad2] text-white font-bold">Go to Sign In</Link>
          {status === 'error' && (
            <Link href="/resend-verification" className="px-4 py-2 rounded-xl bg-white/5 border border-white/10 text-gray-200 font-semibold">
              Resend Link
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#0b0c0e]" />}>
      <VerifyEmailContent />
    </Suspense>
  );
}
