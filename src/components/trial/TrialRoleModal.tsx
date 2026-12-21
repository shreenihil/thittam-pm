'use client';

import React from 'react';
import { Shield, Users, Building2, FolderKanban, CheckSquare, Eye, X, ArrowRight } from 'lucide-react';
import { TRIAL_ROLES } from '@/lib/trial/trialSeedData';
import type { TrialRoleKey } from '@/lib/trial/trialTypes';

const ROLE_ICONS: Record<TrialRoleKey, React.ReactNode> = {
  ADMIN: <Shield size={18} className="text-indigo-400" />,
  HR: <Users size={18} className="text-emerald-400" />,
  HOD: <Building2 size={18} className="text-amber-400" />,
  PM: <FolderKanban size={18} className="text-sky-400" />,
  MEMBER: <CheckSquare size={18} className="text-purple-400" />,
  VIEWER: <Eye size={18} className="text-gray-400" />,
};

interface TrialRoleModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectRole: (role: TrialRoleKey) => void;
}

export const TrialRoleModal: React.FC<TrialRoleModalProps> = ({ isOpen, onClose, onSelectRole }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Choose a trial role">
      <div className="w-full max-w-3xl glass-panel border border-white/10 rounded-2xl p-6 shadow-card-elevated space-y-5 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#5e6ad2]/15 text-indigo-300 border border-[#5e6ad2]/30">
              Isolated Sandbox · Zero Real Data
            </span>
            <h2 className="text-lg font-extrabold text-white mt-2">Choose a Role to Explore Thittam</h2>
            <p className="text-xs text-gray-400 mt-0.5">
              Runs entirely in your browser tab (`sessionStorage`). Switch roles anytime or exit to wipe all trial state.
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close role selector" className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-white/5">
            <X size={16} />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {TRIAL_ROLES.map((role) => (
            <button
              key={role.key}
              type="button"
              onClick={() => onSelectRole(role.key)}
              className="group text-left p-4 rounded-xl bg-[#0e1014] hover:bg-[#151822] border border-white/10 hover:border-[#5e6ad2]/60 transition-all space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="p-2 rounded-lg bg-white/5 border border-white/5">{ROLE_ICONS[role.key]}</span>
                  <div>
                    <div className="text-xs font-bold text-white">{role.label}</div>
                    <div className="text-[10px] font-mono text-gray-500">{role.badge}</div>
                  </div>
                </div>
                <ArrowRight size={14} className="text-gray-600 group-hover:text-indigo-300 group-hover:translate-x-0.5 transition-all" />
              </div>
              <p className="text-[11px] text-gray-400 leading-relaxed">{role.description}</p>
              <div className="flex flex-wrap gap-1">
                {role.capabilities.map((cap) => (
                  <span key={cap} className="text-[10px] px-2 py-0.5 rounded bg-white/[0.04] text-gray-300 border border-white/5">
                    {cap}
                  </span>
                ))}
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
