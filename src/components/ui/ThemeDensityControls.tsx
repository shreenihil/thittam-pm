'use client';

import React, { useEffect, useState } from 'react';
import {
  applyThemeAndDensity,
  loadSavedThemePreferences,
  type DensityMode,
  type ThemeMode,
} from '@/lib/theme';

export const ThemeDensityControls: React.FC = () => {
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [density, setDensity] = useState<DensityMode>('compact');

  useEffect(() => {
    const saved = loadSavedThemePreferences();
    setTheme(saved.theme);
    setDensity(saved.density);
    applyThemeAndDensity(saved.theme, saved.density);
  }, []);

  const updateTheme = (next: ThemeMode) => {
    setTheme(next);
    applyThemeAndDensity(next, density);
  };

  const updateDensity = (next: DensityMode) => {
    setDensity(next);
    applyThemeAndDensity(theme, next);
  };

  return (
    <div className="flex items-center gap-1.5 text-xs no-print">
      <label className="sr-only" htmlFor="theme-select">Color theme</label>
      <select
        id="theme-select"
        value={theme}
        onChange={(e) => updateTheme(e.target.value as ThemeMode)}
        style={{
          background: 'var(--surface-raised)',
          borderColor: 'var(--border-hairline)',
          color: 'var(--text-secondary)',
          borderRadius: 'var(--card-radius)',
        }}
        className="border px-2 py-1 text-xs focus-visible:outline"
      >
        <option value="dark">Dark</option>
        <option value="light">Light</option>
        <option value="high-contrast">High contrast</option>
      </select>

      <label className="sr-only" htmlFor="density-select">Display density</label>
      <select
        id="density-select"
        value={density}
        onChange={(e) => updateDensity(e.target.value as DensityMode)}
        style={{
          background: 'var(--surface-raised)',
          borderColor: 'var(--border-hairline)',
          color: 'var(--text-secondary)',
          borderRadius: 'var(--card-radius)',
        }}
        className="border px-2 py-1 text-xs focus-visible:outline"
      >
        <option value="compact">Compact</option>
        <option value="comfortable">Comfortable</option>
      </select>
    </div>
  );
};
