'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';

interface RegConfig {
  needsSetup: boolean;
  registrationMode: 'invite-only' | 'allowlist' | 'open';
}

export const RegistrationModeLink: React.FC = () => {
  const [config, setConfig] = useState<RegConfig | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/registration-config', { cache: 'no-store' })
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
    <div className="text-center text-xs text-gray-400 pt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
      {config.needsSetup ? (
        <Link href="/setup" className="text-indigo-300 hover:text-indigo-200 font-semibold underline-offset-4 hover:underline">
          First run? Set up owner account
        </Link>
      ) : config.registrationMode === 'invite-only' ? (
        <Link href="/accept-invite" className="text-indigo-300 hover:text-indigo-200 font-semibold underline-offset-4 hover:underline">
          Have an invite?
        </Link>
      ) : (
        <Link href="/signup" className="text-indigo-300 hover:text-indigo-200 font-semibold underline-offset-4 hover:underline">
          Sign up
        </Link>
      )}
      <span aria-hidden="true" className="text-gray-600">·</span>
      <Link href="/signup?mode=local" className="text-gray-400 hover:text-gray-200 underline-offset-4 hover:underline">
        Local-only vault
      </Link>
      <span aria-hidden="true" className="text-gray-600">·</span>
      <Link href="/resend-verification" className="text-gray-400 hover:text-gray-200 underline-offset-4 hover:underline">
        Resend verification
      </Link>
    </div>
  );
};
