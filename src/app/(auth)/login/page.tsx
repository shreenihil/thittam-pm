'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Lock, Mail, AlertCircle, Sparkles, KeyRound } from 'lucide-react';
import Link from 'next/link';
import { TrialEntryButton } from '@/components/trial/TrialEntryButton';
import { RegistrationModeLink } from '@/components/auth/RegistrationModeLink';
import { BrandMark } from '@/components/ui/BrandMark';
import { ThemeDensityControls } from '@/components/ui/ThemeDensityControls';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const router = useRouter();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || 'Login failed');
        return;
      }

      if (data.user?.mustResetPassword) {
        router.push('/reset-password');
      } else {
        router.push('/dashboard');
      }
      router.refresh();
    } catch (err) {
      setError('An unexpected error occurred. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const showDemoHint = process.env.NEXT_PUBLIC_SHOW_DEMO_HINT === 'true';

  const fillCredentials = (userEmail: string) => {
    setEmail(userEmail);
    setPassword('');
    setError('');
  };

  return (
    <div className="min-h-dvh-safe flex flex-col items-center justify-center p-4" style={{ background: 'var(--surface-canvas)', color: 'var(--text-primary)' }}>
      <div className="w-full max-w-md glass-panel p-8 space-y-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <BrandMark name="Thittam" size={28} />
            <h1 className="text-lg font-semibold tracking-tight pt-2" style={{ color: 'var(--text-primary)' }}>Sign in to workspace</h1>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>Self-hosted, role-governed project operations</p>
          </div>
          <ThemeDensityControls />
        </div>

        {/* Error Alert */}
        {error && (
          <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-xl flex items-center gap-2.5 text-xs text-red-400 animate-scale-in">
            <AlertCircle size={16} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleLogin} className="space-y-4">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-gray-300 block">Email Address or Username</label>
            <div className="relative">
              <Mail size={16} className="absolute left-3.5 top-3.5 text-gray-500" />
              <input
                type="email"
                required
                inputMode="email"
                autoComplete="username"
                enterKeyHint="next"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@thittam.local"
                className="w-full bg-[#0c0d10] border border-white/10 hover:border-white/20 focus:border-accent text-xs text-gray-100 pl-10 pr-3.5 py-3 rounded-xl focus:outline-none transition-all duration-200"
              />
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-gray-300 block">Password</label>
              <Link href="/forgot-password" className="text-[11px] hover:underline" style={{ color: 'var(--action-primary)' }}>
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <Lock size={16} className="absolute left-3.5 top-3.5 text-gray-500" />
              <input
                type="password"
                required
                autoComplete="current-password"
                enterKeyHint="go"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full bg-[#0c0d10] border border-white/10 hover:border-white/20 focus:border-accent text-xs text-gray-100 pl-10 pr-3.5 py-3 rounded-xl focus:outline-none transition-all duration-200"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full py-3 bg-accent hover:bg-accent-hover active:scale-[0.99] text-white text-xs font-bold rounded-xl transition-all duration-200  disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
          >
            {isLoading ? (
              <>
                <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                <span>Authenticating Session...</span>
              </>
            ) : (
              <>
                <span>Sign In to Thittam</span>
                <KeyRound size={14} />
              </>
            )}
          </button>
        </form>

        <RegistrationModeLink />

        <TrialEntryButton />

        {/* Quick Fill Credentials Widget (opt-in via NEXT_PUBLIC_SHOW_DEMO_HINT=true, never exposes password) */}
        {showDemoHint && (
        <div className="p-4 bg-white/[0.03] border border-white/5 rounded-xl space-y-2.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-semibold text-gray-300 flex items-center gap-1.5">
              <Sparkles size={12} className="text-accent" />
              Quick Demo Accounts (Email Only):
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {[
              { label: 'Admin', email: 'admin@thittam.local', role: 'Full Control' },
              { label: 'HR', email: 'hr@thittam.local', role: 'Users Mgmt' },
              { label: 'HOD', email: 'hod@thittam.local', role: 'Dept Admin' },
              { label: 'Team Lead', email: 'teamlead@thittam.local', role: 'Lead & Triage' },
              { label: 'Employee', email: 'employee@thittam.local', role: 'Execution' },
              { label: 'Intern', email: 'intern@thittam.local', role: 'Execution' },
            ].map((acc) => (
              <button
                key={acc.email}
                type="button"
                onClick={() => fillCredentials(acc.email)}
                className="px-2.5 py-1.5 bg-[#0e1014] hover:bg-[#151720] border border-white/5 hover:border-accent/40 rounded-lg text-left transition-all text-[11px] group flex items-center justify-between"
              >
                <div className="truncate">
                  <span className="font-semibold text-gray-200 group-hover:text-white block truncate">
                    {acc.label}
                  </span>
                  <span className="text-[10px] text-gray-500 font-mono block truncate">
                    {acc.email}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
        )}

        <footer className="pt-3 border-t flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px]" style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-faint)' }}>
          <Link href="/setup-guide" className="hover:underline">Setup Guide</Link>
          <span aria-hidden="true">·</span>
          <Link href="/trust" className="hover:underline">Trust & security</Link>
          <span aria-hidden="true">·</span>
          <Link href="/accessibility" className="hover:underline">Accessibility</Link>
          <span aria-hidden="true">·</span>
          <Link href="/api/status" className="hover:underline">Status</Link>
        </footer>
      </div>
    </div>
  );
}
