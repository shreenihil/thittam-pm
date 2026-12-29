'use client';

import React, { useEffect, useState } from 'react';
import {
  applyThemeAndDensity,
  loadSavedThemePreferences,
  THEME_PALETTES,
  type DensityMode,
  type ThemeMode,
  type ThemePaletteId,
} from '@/lib/theme';

export const ThemeDensityControls: React.FC<{ showPalette?: boolean }> = ({ showPalette = true }) => {
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [density, setDensity] = useState<DensityMode>('compact');
  const [palette, setPalette] = useState<ThemePaletteId>('harbor');

  useEffect(() => {
    const saved = loadSavedThemePreferences();
    setTheme(saved.theme);
    setDensity(saved.density);
    setPalette(saved.palette);
    applyThemeAndDensity(saved.theme, saved.density, saved.palette, saved.customHue);
  }, []);

  const update = (nextTheme: ThemeMode, nextDensity: DensityMode, nextPalette: ThemePaletteId) => {
    setTheme(nextTheme);
    setDensity(nextDensity);
    setPalette(nextPalette);
    applyThemeAndDensity(nextTheme, nextDensity, nextPalette);
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs no-print">
      {showPalette && (
        <>
          <label className="sr-only" htmlFor="palette-select">Color palette</label>
          <select
            id="palette-select"
            value={palette}
            onChange={(e) => update(theme, density, e.target.value as ThemePaletteId)}
            style={{
              background: 'var(--surface-raised)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-secondary)',
              borderRadius: 'var(--card-radius)',
            }}
            className="border px-2 py-1 text-xs focus-visible:outline"
          >
            {THEME_PALETTES.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </>
      )}

      <label className="sr-only" htmlFor="theme-select">Color theme</label>
      <select
        id="theme-select"
        value={theme}
        onChange={(e) => update(e.target.value as ThemeMode, density, palette)}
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
        <option value="system">System</option>
      </select>

      <label className="sr-only" htmlFor="density-select">Display density</label>
      <select
        id="density-select"
        value={density}
        onChange={(e) => update(theme, e.target.value as DensityMode, palette)}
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
