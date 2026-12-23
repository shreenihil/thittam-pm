import React from 'react';
import Link from 'next/link';
import { BrandMark } from '@/components/ui/BrandMark';

const VPAT_ROWS = [
  { criterion: '1.4.3 Contrast (Minimum)', level: 'AA', status: 'Supports', notes: 'OKLCH dark, light, and high-contrast themes validated against WCAG 2.2 AA (4.5:1+).' },
  { criterion: '1.4.10 Reflow (320px)', level: 'AA', status: 'Supports', notes: 'Verified zero horizontal overflow across 320px–2560px in automated Playwright matrix.' },
  { criterion: '2.1.1 Keyboard', level: 'A', status: 'Supports', notes: 'Keyboard sensors and non-drag "Move to…" menus on Kanban; skip-to-content link present.' },
  { criterion: '2.3.3 Animation from Interactions', level: 'AAA', status: 'Supports', notes: 'All transitions disabled under prefers-reduced-motion: reduce.' },
  { criterion: '2.4.7 Focus Visible', level: 'AA', status: 'Supports', notes: 'High-visibility :focus-visible outline across interactive controls; Forced Colors mode supported.' },
  { criterion: '2.5.8 Target Size (Minimum)', level: 'AA', status: 'Supports', notes: 'Minimum 44px touch targets enforced on coarse-pointer and mobile viewports.' },
  { criterion: '4.1.3 Status Messages', level: 'AA', status: 'Supports', notes: 'Auth errors, offline banner, and toast updates announced via aria-live regions.' },
];

export default function AccessibilityPage() {
  return (
    <div className="min-h-dvh-safe py-10 px-4" style={{ background: 'var(--surface-canvas)', color: 'var(--text-primary)' }}>
      <div className="max-w-4xl mx-auto space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b pb-5" style={{ borderColor: 'var(--border-hairline)' }}>
          <div>
            <BrandMark name="Thittam" size={24} />
            <h1 className="text-xl font-semibold tracking-tight pt-1">Accessibility Statement & VPAT Template</h1>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>Target conformance: WCAG 2.2 Level AA</p>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <Link href="/trust" className="underline underline-offset-4" style={{ color: 'var(--text-secondary)' }}>Trust center</Link>
            <Link href="/login" className="underline underline-offset-4" style={{ color: 'var(--text-secondary)' }}>Sign in</Link>
          </div>
        </header>

        <p className="text-xs leading-relaxed prose-cap" style={{ color: 'var(--text-secondary)' }}>
          Thittam PM is designed to conform to WCAG 2.2 Level AA across desktop, tablet, mobile, keyboard-only, and assistive-technology workflows. Screen-reader testing on physical VoiceOver, TalkBack, NVDA, and JAWS devices is recommended as part of procurement acceptance.
        </p>

        <div className="overflow-x-auto glass-panel">
          <table className="w-full text-left text-xs">
            <thead className="border-b" style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-muted)' }}>
              <tr>
                <th className="py-2.5 px-3 font-medium">Criterion</th>
                <th className="py-2.5 px-3 font-medium">Level</th>
                <th className="py-2.5 px-3 font-medium">Status</th>
                <th className="py-2.5 px-3 font-medium">Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--border-hairline)' }}>
              {VPAT_ROWS.map((r) => (
                <tr key={r.criterion}>
                  <td className="py-2.5 px-3 font-medium whitespace-nowrap">{r.criterion}</td>
                  <td className="py-2.5 px-3 font-mono">{r.level}</td>
                  <td className="py-2.5 px-3 font-medium" style={{ color: 'var(--status-success)' }}>{r.status}</td>
                  <td className="py-2.5 px-3" style={{ color: 'var(--text-secondary)' }}>{r.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
