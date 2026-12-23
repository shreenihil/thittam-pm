/**
 * Automated Design Token & Slop Audit Script.
 * Verifies zero external font CDNs, zero banned violet #5e6ad2, zero blur glassmorphism,
 * zero glow shadows, and presence of 3-tier OKLCH tokens.
 */
import fs from 'node:fs';
import path from 'node:path';

const violations = [];

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) walk(f, out);
    else if (/\.(ts|tsx|css|js)$/.test(e.name)) out.push(f);
  }
  return out;
}

const checks = [
  { name: 'External font CDN (fonts.googleapis.com)', re: /fonts\.googleapis\.com|fonts\.gstatic\.com/ },
  { name: 'Banned violet accent (#5e6ad2)', re: /#5e6ad2/i },
  { name: 'Backdrop blur glassmorphism in CSS', re: /backdrop-filter\s*:\s*blur/i },
  { name: 'Glow shadow utility definition', re: /box-shadow\s*:\s*0\s+0\s+2[0-9]px/i },
  { name: 'Banned font family (Inter / Space Grotesk)', re: /font-family\s*:\s*['"]?(Inter|Space Grotesk)/i },
];

for (const file of walk('src')) {
  const src = fs.readFileSync(file, 'utf8');
  for (const c of checks) {
    if (c.re.test(src)) {
      violations.push(`${file}: ${c.name}`);
    }
  }
}

const tokensCss = fs.readFileSync('src/styles/tokens.css', 'utf8');
for (const req of ['--p-brand-hue: 185', '[data-theme=\'light\']', '[data-theme=\'high-contrast\']', '[data-density=\'comfortable\']', 'oklch(', 'tabular-nums']) {
  if (!tokensCss.includes(req)) violations.push(`src/styles/tokens.css missing: ${req}`);
}

if (!fs.existsSync('tokens.dtcg.json')) {
  violations.push('tokens.dtcg.json missing');
}

if (violations.length > 0) {
  console.error('TOKEN AUDIT FAILED:\n' + violations.map((v) => `  - ${v}`).join('\n'));
  process.exit(1);
}

console.log('TOKEN & SLOP AUDIT: PASS (0 violations across src/, tokens.css, tokens.dtcg.json)');
