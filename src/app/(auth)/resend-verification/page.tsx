'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Mail } from 'lucide-react';

export default function ResendVerificationPage() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMessage('');
    try {
      const res = await fetch('/api/auth/resend-verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      setMessage(data.message || 'If an unverified account matches that email, a fresh verification link has been sent.');
    } catch {
      setMessage('If an unverified account matches that email, a fresh verification link has been sent.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0b0c0e] bg-mesh-dark flex items-center justify-center p-4">
      <div className="w-full max-w-md glass-panel rounded-2xl p-8 border border-white/10 space-y-5">
        <div className="text-center space-y-1">
          <Mail className="mx-auto text-indigo-400" size={26} />
          <h1 className="text-xl font-extrabold text-white">Resend Verification Email</h1>
          <p className="text-xs text-gray-400">We will send a new 24-hour single-use link if your account is unverified.</p>
        </div>

        <div aria-live="polite">
          {message && (
            <div role="status" className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl flex items-center gap-2 text-xs text-emerald-200">
              <CheckCircle2 size={15} className="shrink-0" />
              <span>{message}</span>
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label htmlFor="rv-email" className="text-xs font-semibold text-gray-300 block mb-1">Email Address</label>
            <input id="rv-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="w-full bg-[#0c0d10] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-gray-100" />
          </div>
          <button type="submit" disabled={loading} className="w-full py-2.5 bg-[#5e6ad2] hover:bg-[#4e5ac0] text-white text-xs font-bold rounded-xl disabled:opacity-50">
            {loading ? 'Sending...' : 'Send Verification Link'}
          </button>
        </form>

        <div className="text-center text-xs text-gray-400">
          <Link href="/login" className="text-indigo-300 hover:underline font-semibold">Back to Sign In</Link>
        </div>
      </div>
    </div>
  );
}
