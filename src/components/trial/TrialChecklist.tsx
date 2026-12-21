'use client';

import React, { useState } from 'react';
import { CheckCircle2, Circle, ChevronDown, ChevronUp, X, RotateCcw, Sparkles } from 'lucide-react';
import { ROLE_CHECKLISTS } from '@/lib/trial/trialSeedData';
import type { TrialRoleKey } from '@/lib/trial/trialTypes';

interface TrialChecklistProps {
  role: TrialRoleKey;
  completedIds: string[];
  onToggle: (id: string) => void;
}

export const TrialChecklist: React.FC<TrialChecklistProps> = ({ role, completedIds, onToggle }) => {
  const [minimized, setMinimized] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  const items = ROLE_CHECKLISTS[role] ?? [];
  const doneCount = items.filter((i) => completedIds.includes(i.id)).length;

  if (dismissed) {
    return (
      <button
        type="button"
        onClick={() => setDismissed(false)}
        className="fixed bottom-4 right-4 z-30 inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-[#151822] hover:bg-[#1c2030] border border-[#5e6ad2]/40 text-indigo-200 text-xs font-semibold shadow-card-elevated"
      >
        <RotateCcw size={12} />
        Replay Checklist ({doneCount}/{items.length})
      </button>
    );
  }

  return (
    <aside className="fixed bottom-4 right-4 z-30 w-72 glass-panel border border-[#5e6ad2]/30 rounded-2xl shadow-card-elevated overflow-hidden">
      <div className="px-3.5 py-2.5 bg-[#5e6ad2]/15 border-b border-white/10 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-white">
          <Sparkles size={13} className="text-indigo-300" />
          Try These Features
          <span className="text-[10px] font-mono text-indigo-200 bg-black/30 px-1.5 py-0.5 rounded">
            {doneCount}/{items.length}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => setMinimized((m) => !m)} aria-label="Toggle checklist" className="p-1 rounded hover:bg-white/10 text-gray-300">
            {minimized ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>
          <button type="button" onClick={() => setDismissed(true)} aria-label="Skip checklist" className="p-1 rounded hover:bg-white/10 text-gray-300">
            <X size={13} />
          </button>
        </div>
      </div>

      {!minimized && (
        <ul className="p-3 space-y-2 bg-[#0d0f14]/95">
          {items.map((item) => {
            const done = completedIds.includes(item.id);
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => onToggle(item.id)}
                  className="w-full text-left flex items-start gap-2 text-[11px] group"
                >
                  {done ? (
                    <CheckCircle2 size={14} className="text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <Circle size={14} className="text-gray-500 group-hover:text-indigo-300 shrink-0 mt-0.5" />
                  )}
                  <span className={done ? 'line-through text-gray-500' : 'text-gray-200 group-hover:text-white'}>
                    {item.text}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
};
