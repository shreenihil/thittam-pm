import { getSafeStorageItem, setSafeStorageItem } from './compat';

export type ThemeMode = 'dark' | 'light' | 'high-contrast' | 'system';
export type DensityMode = 'compact' | 'comfortable';
export type ThemePaletteId =
  | 'harbor'
  | 'ember'
  | 'fern'
  | 'terracotta'
  | 'graphite'
  | 'ocean'
  | 'saffron'
  | 'rosewood';

export interface ThemePaletteMeta {
  id: ThemePaletteId;
  name: string;
  hue: number;
  swatchHex: string;
  description: string;
}

/** 8 curated themes — all hues strictly outside the 240-300° violet band. */
export const THEME_PALETTES: ThemePaletteMeta[] = [
  { id: 'harbor', name: 'Harbor', hue: 185, swatchHex: '#0f766e', description: 'Mineral teal' },
  { id: 'ember', name: 'Ember', hue: 48, swatchHex: '#b45309', description: 'Amber & charcoal' },
  { id: 'fern', name: 'Fern', hue: 152, swatchHex: '#15803d', description: 'Botanical green' },
  { id: 'terracotta', name: 'Terracotta', hue: 32, swatchHex: '#c2410c', description: 'Warm clay' },
  { id: 'graphite', name: 'Graphite', hue: 215, swatchHex: '#475569', description: 'Calm neutral' },
  { id: 'ocean', name: 'Ocean', hue: 208, swatchHex: '#0369a1', description: 'Deep cyan-blue' },
  { id: 'saffron', name: 'Saffron', hue: 78, swatchHex: '#a16207', description: 'Muted gold' },
  { id: 'rosewood', name: 'Rosewood', hue: 16, swatchHex: '#be123c', description: 'Deep rosewood' },
];

/** Colorblind-safe chart palette (Okabe-Ito inspired) paired with dash/label cues. */
export const COLORBLIND_CHART_PALETTE = [
  { hex: '#0072B2', label: 'Primary', pattern: 'solid' },
  { hex: '#E69F00', label: 'Secondary', pattern: 'diagonal' },
  { hex: '#009E73', label: 'Success', pattern: 'dots' },
  { hex: '#D55E00', label: 'Warning', pattern: 'cross' },
  { hex: '#56B4E9', label: 'Info', pattern: 'horizontal' },
  { hex: '#CC79A7', label: 'Accent', pattern: 'vertical' },
];

export const THEME_KEY = 'thittam_theme_v1';
export const PALETTE_KEY = 'thittam_palette_v1';
export const DENSITY_KEY = 'thittam_density_v1';
export const CUSTOM_HUE_KEY = 'thittam_custom_hue_v1';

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

export function validateEnterpriseAccentHue(hue: number): { valid: boolean; error?: string } {
  if (!Number.isFinite(hue) || hue < 0 || hue > 360) {
    return { valid: false, error: 'Hue must be a number between 0 and 360.' };
  }
  if (hue >= 240 && hue <= 300) {
    return { valid: false, error: 'Hue in 240–300° violet band is disallowed by design policy. Choose Harbor (185°), Fern (152°), Ember (48°), or Ocean (208°).' };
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

export function resolveSystemThemeMode(): 'dark' | 'light' {
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: light)').matches) {
    return 'light';
  }
  return 'dark';
}

export function applyThemeAndDensity(
  theme: ThemeMode,
  density: DensityMode,
  palette: ThemePaletteId = 'harbor',
  customHue?: number | null
) {
  if (typeof document === 'undefined') return;
  const resolvedMode = theme === 'system' ? resolveSystemThemeMode() : theme;
  const root = document.documentElement;
  root.setAttribute('data-theme', resolvedMode);
  root.setAttribute('data-density', density);
  root.setAttribute('data-palette', palette);

  const meta = THEME_PALETTES.find((p) => p.id === palette) ?? THEME_PALETTES[0];
  const hue = typeof customHue === 'number' && validateEnterpriseAccentHue(customHue).valid ? customHue : meta.hue;
  root.style.setProperty('--p-brand-hue', String(hue));

  if (resolvedMode === 'light') {
    root.classList.remove('dark');
  } else {
    root.classList.add('dark');
  }
  setSafeStorageItem(THEME_KEY, theme, 'local');
  setSafeStorageItem(DENSITY_KEY, density, 'local');
  setSafeStorageItem(PALETTE_KEY, palette, 'local');
  if (typeof customHue === 'number' && validateEnterpriseAccentHue(customHue).valid) {
    setSafeStorageItem(CUSTOM_HUE_KEY, String(customHue), 'local');
  }
}

export function loadSavedThemePreferences(): {
  theme: ThemeMode;
  density: DensityMode;
  palette: ThemePaletteId;
  customHue: number | null;
} {
  const t = getSafeStorageItem(THEME_KEY, 'local').value as ThemeMode | null;
  const d = getSafeStorageItem(DENSITY_KEY, 'local').value as DensityMode | null;
  const p = getSafeStorageItem(PALETTE_KEY, 'local').value as ThemePaletteId | null;
  const ch = getSafeStorageItem(CUSTOM_HUE_KEY, 'local').value;
  const theme: ThemeMode = t === 'light' || t === 'high-contrast' || t === 'dark' || t === 'system' ? t : 'dark';
  const density: DensityMode = d === 'comfortable' || d === 'compact' ? d : 'compact';
  const palette: ThemePaletteId = THEME_PALETTES.some((x) => x.id === p) ? (p as ThemePaletteId) : 'harbor';
  const parsedHue = ch ? Number(ch) : NaN;
  const customHue = Number.isFinite(parsedHue) && validateEnterpriseAccentHue(parsedHue).valid ? parsedHue : null;
  return { theme, density, palette, customHue };
}
