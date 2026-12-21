'use client';

import React from 'react';
import { FlaskConical, RotateCcw, LogOut } from 'lucide-react';
import { TRIAL_ROLES } from '@/lib/trial/trialSeedData';
import type { TrialRoleKey } from '@/lib/trial/trialTypes';

interface TrialBannerProps {
  activeRole: TrialRoleKey;
  onSwitchRole: (role: TrialRoleKey) => void;
  onReset: () => void;
  onExit: () => void;
}

export const TrialBanner: React.FC<TrialBannerProps> = ({ activeRole, onSwitchRole, onReset, onExit }) => {
  const meta = TRIAL_ROLES.find((r) => r.key === activeRole) ?? TRIAL_ROLES[0];

  return (
    <header className="sticky top-0 z-40 w-full bg-amber-500/10 border-b border-amber-500/30 backdrop-blur-md px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
      <div className="flex items-center gap-2.5 flex-wrap">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200 font-bold tracking-wide text-[11px]">
          <FlaskConical size={13} />
          TRIAL: {meta.badge}
        </span>
        <span className="text-[11px] text-amber-100/80 hidden sm:inline">
          Acme Demo Corp · Isolated in-tab sandbox (`sessionStorage`) · No real data or outbound calls
        </span>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <label className="sr-only" htmlFor="trial-role-switch">Switch Role</label>
        <select
          id="trial-role-switch"
          value={activeRole}
          onChange={(e) => onSwitchRole(e.target.value as TrialRoleKey)}
          className="bg-[#0e1014] border border-white/15 rounded-lg px-2.5 py-1 text-[11px] text-gray-100 font-semibold focus:outline-none focus:border-[#5e6ad2]"
        >
          {TRIAL_ROLES.map((r) => (
            <option key={r.key} value={r.key}>
              Switch Role: {r.label}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={onReset}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-semibold text-gray-200 transition-colors"
        >
          <RotateCcw size={12} />
          Reset Sample Data
        </button>

        <button
          type="button"
          onClick={onExit}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-[11px] font-semibold text-red-200 transition-colors"
        >
          <LogOut size={12} />
          Exit Trial
        </button>
      </div>
    </header>
  );
};
