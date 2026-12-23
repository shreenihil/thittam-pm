import React from 'react';

interface BrandMarkProps {
  name?: string;
  size?: number;
  showWordmark?: boolean;
}

/**
 * Restrained geometric brand mark (flat architectural bars, single brand hue, zero gradients).
 */
export const BrandMark: React.FC<BrandMarkProps> = ({
  name = 'Thittam',
  size = 24,
  showWordmark = true,
}) => (
  <span className="inline-flex items-center gap-2 select-none">
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect x="2" y="2" width="20" height="20" rx="4" fill="var(--action-primary)" />
      <rect x="6" y="7" width="12" height="2.4" rx="1" fill="var(--action-primary-fg)" />
      <rect x="10.8" y="10.6" width="2.4" height="6.8" rx="1" fill="var(--action-primary-fg)" />
      <rect x="6" y="11" width="3" height="2.2" rx="0.8" fill="var(--action-primary-fg)" opacity="0.65" />
    </svg>
    {showWordmark && (
      <span
        className="font-semibold tracking-tight text-sm"
        style={{ color: 'var(--text-primary)' }}
      >
        {name}
      </span>
    )}
  </span>
);
