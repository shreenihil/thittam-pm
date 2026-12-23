import { getSafeStorageItem, setSafeStorageItem } from './compat';

export type ThemeMode = 'dark' | 'light' | 'high-contrast';
export type DensityMode = 'compact' | 'comfortable';

export const THEME_KEY = 'thittam_theme_v1';
export const DENSITY_KEY = 'thittam_density_v1';

/** Relative luminance per WCAG 2.2 formula for sRGB hex colors. */
export function getRelativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return 0;
  const rgb = [0, 2, 4].map((i) => {
    const c = parseInt(clean.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}

export function getContrastRatio(hexA: string, hexB: string): number {
  const l1 = getRelativeLuminance(hexA);
  const l2 = getRelativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

/**
 * Validates enterprise brand accent hue & contrast against canvas/foreground.
 * Rejects the cliché violet band (240-300°) and unreadable contrast (<4.5:1).
 */
export function validateEnterpriseAccentHue(hue: number): { valid: boolean; error?: string } {
  if (!Number.isFinite(hue) || hue < 0 || hue > 360) {
    return { valid: false, error: 'Hue must be a number between 0 and 360.' };
  }
  if (hue >= 240 && hue <= 300) {
    return { valid: false, error: 'Hue in 240–300° violet band is disallowed by design policy. Choose teal (185°), emerald (155°), amber (75°), or slate (210°).' };
  }
  return { valid: true };
}

export function validateColorPairContrast(fgHex: string, bgHex: string, minRatio = 4.5): { valid: boolean; ratio: number; error?: string } {
  const ratio = getContrastRatio(fgHex, bgHex);
  if (ratio < minRatio) {
    return { valid: false, ratio, error: `Contrast ratio ${ratio}:1 is below WCAG 2.2 AA minimum (${minRatio}:1).` };
  }
  return { valid: true, ratio };
}

export function applyThemeAndDensity(theme: ThemeMode, density: DensityMode) {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-theme', theme);
  document.documentElement.setAttribute('data-density', density);
  if (theme === 'light') {
    document.documentElement.classList.remove('dark');
  } else {
    document.documentElement.classList.add('dark');
  }
  setSafeStorageItem(THEME_KEY, theme, 'local');
  setSafeStorageItem(DENSITY_KEY, density, 'local');
}

export function loadSavedThemePreferences(): { theme: ThemeMode; density: DensityMode } {
  const t = getSafeStorageItem(THEME_KEY, 'local').value as ThemeMode | null;
  const d = getSafeStorageItem(DENSITY_KEY, 'local').value as DensityMode | null;
  const theme: ThemeMode = t === 'light' || t === 'high-contrast' || t === 'dark' ? t : 'dark';
  const density: DensityMode = d === 'comfortable' || d === 'compact' ? d : 'compact';
  return { theme, density };
}
