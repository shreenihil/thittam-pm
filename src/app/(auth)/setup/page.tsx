'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { AlertCircle, ShieldCheck } from 'lucide-react';
import { PasswordStrengthMeter } from '@/components/auth/PasswordStrengthMeter';

export default function OwnerSetupPage() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [locked, setLocked] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetch('/api/auth/registration-config', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        if (d && d.needsSetup === false) setLocked(true);
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password, termsAccepted, privacyAccepted }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 403) setLocked(true);
        setError(data.error || 'Setup failed.');
        return;
      }
      router.push('/dashboard');
      router.refresh();
    } catch {
      setError('Unexpected error during owner setup.');
    } finally {
      setLoading(false);
    }
  };

  if (locked) {
    return (
      <div className="min-h-screen bg-[#0b0c0e] bg-mesh-dark flex items-center justify-center p-4">
        <div className="w-full max-w-md glass-panel rounded-2xl p-8 border border-white/10 text-center space-y-3">
          <h1 className="text-lg font-bold text-white">Setup Already Completed</h1>
          <p className="text-xs text-gray-400">This workspace already has an owner account. Owner Setup Wizard is permanently locked.</p>
          <Link href="/login" className="inline-block px-4 py-2 bg-[#5e6ad2] text-white text-xs font-bold rounded-xl">Go to Sign In</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0b0c0e] bg-mesh-dark flex items-center justify-center p-4">
      <div className="w-full max-w-md glass-panel rounded-2xl p-8 border border-white/10 space-y-5">
        <div className="text-center space-y-1">
          <ShieldCheck className="mx-auto text-indigo-400" size={28} />
          <h1 className="text-xl font-extrabold text-white">Owner Setup Wizard</h1>
          <p className="text-xs text-gray-400">Create the root administrator account. This screen locks permanently after completion.</p>
        </div>

        <div aria-live="polite">
          {error && (
            <div role="alert" className="p-3 bg-red-500/10 border border-red-500/30 rounded-xl flex items-center gap-2 text-xs text-red-300">
              <AlertCircle size={15} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label htmlFor="ow-name" className="text-xs font-semibold text-gray-300 block mb-1">Owner Name</label>
            <input id="ow-name" type="text" required value={name} onChange={(e) => setName(e.target.value)} className="w-full bg-[#0c0d10] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-gray-100" />
          </div>
          <div>
            <label htmlFor="ow-email" className="text-xs font-semibold text-gray-300 block mb-1">Owner Email</label>
            <input id="ow-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="w-full bg-[#0c0d10] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-gray-100" />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="ow-pw" className="text-xs font-semibold text-gray-300 block">Password</label>
            <input id="ow-pw" type="password" required minLength={12} value={password} onChange={(e) => setPassword(e.target.value)} className="w-full bg-[#0c0d10] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-gray-100" />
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
            {loading ? 'Creating owner...' : 'Initialize Workspace Owner'}
          </button>
        </form>
      </div>
    </div>
  );
}
