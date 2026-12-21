'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { FlaskConical } from 'lucide-react';
import { TrialRoleModal } from './TrialRoleModal';
import type { TrialRoleKey } from '@/lib/trial/trialTypes';

export const TrialEntryButton: React.FC = () => {
  const router = useRouter();
  const [enabled, setEnabled] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/trial/status', { cache: 'no-store' })
      .then((r) => r.json())
      .then((data) => {
        if (active && data?.enabled) setEnabled(true);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  if (!enabled) return null;

  const handleSelectRole = (role: TrialRoleKey) => {
    setIsModalOpen(false);
    router.push(`/trial?role=${role}`);
  };

  return (
    <>
      <div className="relative flex items-center py-1">
        <div className="flex-grow border-t border-white/10" />
        <span className="shrink-0 mx-3 text-[10px] uppercase tracking-wider text-gray-500">or explore instantly</span>
        <div className="flex-grow border-t border-white/10" />
      </div>

      <button
        type="button"
        onClick={() => setIsModalOpen(true)}
        className="w-full py-2.5 bg-white/[0.04] hover:bg-white/[0.08] border border-[#5e6ad2]/40 hover:border-[#5e6ad2]/70 text-indigo-200 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-2"
      >
        <FlaskConical size={14} />
        <span>Try Demo / Launch Trial</span>
      </button>

      <TrialRoleModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} onSelectRole={handleSelectRole} />
    </>
  );
};
