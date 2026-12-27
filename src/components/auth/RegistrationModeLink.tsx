'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { loadLocalProfiles } from '@/lib/registration/localOnlyVault';

interface RegConfig {
  needsSetup: boolean;
  registrationMode: 'invite-only' | 'allowlist' | 'open';
}

export const RegistrationModeLink: React.FC = () => {
  const [config, setConfig] = useState<RegConfig | null>(null);
  const [localCount, setLocalCount] = useState(0);

  useEffect(() => {
    setLocalCount(loadLocalProfiles().length);
    let active = true;
    fetch('/api/auth/config', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        if (active && d?.registrationMode) {
          setConfig({ needsSetup: Boolean(d.needsSetup), registrationMode: d.registrationMode });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  if (!config) return null;

  return (
    <div className="text-center text-xs pt-2 space-y-1.5" style={{ color: 'var(--text-muted)' }}>
      {localCount > 0 && (
        <div className="text-[11px] font-mono" style={{ color: 'var(--action-primary)' }}>
          Using local mode on this device ({localCount} encrypted profile{localCount === 1 ? '' : 's'})
        </div>
      )}
      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
        {config.needsSetup ? (
          <Link href="/setup" className="font-semibold underline-offset-4 hover:underline" style={{ color: 'var(--action-primary)' }}>
            First run? Set up owner account
          </Link>
        ) : config.registrationMode === 'invite-only' ? (
          <Link href="/accept-invite" className="font-semibold underline-offset-4 hover:underline" style={{ color: 'var(--action-primary)' }}>
            Have an invite?
          </Link>
        ) : (
          <Link href="/signup" className="font-semibold underline-offset-4 hover:underline" style={{ color: 'var(--action-primary)' }}>
            Create account
          </Link>
        )}
        <span aria-hidden="true">·</span>
        <Link href="/local" className="underline-offset-4 hover:underline">
          Local-only vault
        </Link>
        <span aria-hidden="true">·</span>
        <Link href="/resend-verification" className="underline-offset-4 hover:underline">
          Resend verification
        </Link>
      </div>
    </div>
  );
};
