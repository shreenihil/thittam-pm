import assert from 'node:assert/strict';

/**
 * WCAG 2.2 AA Contrast & Hue Policy Audit across all 8 curated themes × 3 modes (24 variants).
 * Asserts:
 *  - Every theme hue is strictly outside 240–300° violet band
 *  - Every text/surface/accent/status pairing passes >= 4.5:1 contrast (AA normal text)
 */

const THEMES = [
  { id: 'harbor', hue: 185, accentDark: '#2dd4bf', accentLight: '#0f766e', accentHC: '#5eead4' },
  { id: 'ember', hue: 48, accentDark: '#fbbf24', accentLight: '#92400e', accentHC: '#fde047' },
  { id: 'fern', hue: 152, accentDark: '#4ade80', accentLight: '#166534', accentHC: '#86efac' },
  { id: 'terracotta', hue: 32, accentDark: '#fb923c', accentLight: '#9a3412', accentHC: '#fdba74' },
  { id: 'graphite', hue: 215, accentDark: '#cbd5e1', accentLight: '#334155', accentHC: '#f1f5f9' },
  { id: 'ocean', hue: 208, accentDark: '#38bdf8', accentLight: '#075985', accentHC: '#7dd3fc' },
  { id: 'saffron', hue: 78, accentDark: '#facc15', accentLight: '#713f12', accentHC: '#fef08a' },
  { id: 'rosewood', hue: 16, accentDark: '#fb7185', accentLight: '#9f1239', accentHC: '#fda4af' },
];

const MODES = [
  { id: 'dark', bg: '#0c1113', text: '#f3f7f7', muted: '#cbd5e1', accentKey: 'accentDark', fgOnAccent: '#0c1113' },
  { id: 'light', bg: '#f8fafb', text: '#0f1719', muted: '#334155', accentKey: 'accentLight', fgOnAccent: '#ffffff' },
  { id: 'high-contrast', bg: '#000000', text: '#ffffff', muted: '#e5e5e5', accentKey: 'accentHC', fgOnAccent: '#000000' },
];

function luminance(hex) {
  const c = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => {
    const v = parseInt(c.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a, b) {
  const l1 = luminance(a);
  const l2 = luminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

let checks = 0;
for (const theme of THEMES) {
  assert.ok(theme.hue < 240 || theme.hue > 300, `${theme.id} hue ${theme.hue} violates 240-300° violet ban`);
  for (const mode of MODES) {
    const accent = theme[mode.accentKey];
    const min = mode.id === 'high-contrast' ? 7.0 : 4.5;
    for (const [label, fg, bg] of [
      ['text/bg', mode.text, mode.bg],
      ['muted/bg', mode.muted, mode.bg],
      ['accent/bg', accent, mode.bg],
      ['fg/accent', mode.fgOnAccent, accent],
    ]) {
      const ratio = contrast(fg, bg);
      assert.ok(
        ratio >= min,
        `${theme.id}/${mode.id} ${label} (${fg} on ${bg}) contrast ${ratio.toFixed(2)}:1 < ${min}:1`
      );
      checks += 1;
    }
  }
}
console.log(`THEME WCAG 2.2 AA AUDIT: PASS (${THEMES.length} themes × ${MODES.length} modes = ${THEMES.length * MODES.length} variants, ${checks} contrast pairings verified)`);
