'use client';

import React from 'react';

interface PasswordStrengthMeterProps {
  password: string;
}

export const PasswordStrengthMeter: React.FC<PasswordStrengthMeterProps> = ({ password }) => {
  const len = password.length;
  let score = 0;
  if (len >= 12) score = 2;
  else if (len >= 8) score = 1;
  if (len >= 16) score += 1;
  if (len >= 12 && (new Set(password).size >= 10 || password.includes(' '))) score += 1;
  score = Math.min(4, score);

  const labels = ['Too short (min 12 chars)', 'Too short (min 12 chars)', 'Fair', 'Strong', 'Very strong'];
  const colors = ['bg-red-500', 'bg-amber-500', 'bg-sky-400', 'bg-emerald-400', 'bg-emerald-300'];

  if (!password) {
    return <p className="text-[11px] text-gray-500">Minimum 12 characters. Passphrases are encouraged.</p>;
  }

  return (
    <div className="space-y-1" aria-live="polite">
      <div className="grid grid-cols-4 gap-1">
        {[1, 2, 3, 4].map((step) => (
          <div
            key={step}
            className={`h-1 rounded-full transition-colors ${step <= score ? colors[score] : 'bg-white/10'}`}
          />
        ))}
      </div>
      <p className="text-[11px] text-gray-400">
        Strength: <span className="font-semibold text-gray-200">{labels[score]}</span> ({len} chars)
      </p>
    </div>
  );
};
