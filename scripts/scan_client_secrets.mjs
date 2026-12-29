import fs from 'fs';
import path from 'path';

/**
 * Build-time secret key scanner for client-facing files (`'use client'` components, `public/`, `dist-static/`).
 * Fails immediately if server-only service/admin keys appear in browser code.
 */

const root = process.cwd();
const FORBIDDEN_PATTERNS = [
  { name: 'SUPABASE_SERVICE_ROLE_KEY', re: /SUPABASE_SERVICE_ROLE_KEY/ },
  { name: 'FIREBASE_PRIVATE_KEY', re: /FIREBASE_PRIVATE_KEY|private_key_id/ },
  { name: 'AWS/S3_SECRET_ACCESS_KEY', re: /S3_SECRET_ACCESS_KEY|AWS_SECRET_ACCESS_KEY/ },
  { name: 'CUSTOM_AUTH_API_TOKEN', re: /CUSTOM_AUTH_API_TOKEN/ },
  { name: 'CRON_SECRET', re: /CRON_SECRET/ },
  { name: 'PEM_PRIVATE_KEY', re: /BEGIN (RSA |EC |)PRIVATE KEY/ },
  { name: 'HARDCODED_STRIPE_OR_SK', re: /\bsk_(live|test)_[A-Za-z0-9]{16,}/ },
];

const findings = [];

function scanFile(filePath, isClientGuaranteed = false) {
  const text = fs.readFileSync(filePath, 'utf8');
  const isClient = isClientGuaranteed || /^\s*['"]use client['"]/m.test(text);
  if (!isClient) return;
  for (const pat of FORBIDDEN_PATTERNS) {
    if (pat.re.test(text)) {
      findings.push(`${path.relative(root, filePath)}: matched ${pat.name}`);
    }
  }
}

function walk(dir, forceClient = false) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, forceClient);
    else if (/\.(ts|tsx|js|jsx|mjs|json|html)$/.test(entry.name)) scanFile(full, forceClient);
  }
}

walk(path.join(root, 'src'), false);
walk(path.join(root, 'public'), true);
walk(path.join(root, 'dist-static'), true);

if (findings.length > 0) {
  console.error('CLIENT SECRET SCAN FAILED:\n - ' + findings.join('\n - '));
  process.exit(1);
}
console.log('CLIENT SECRET SCAN: PASS (zero server/service keys in client files)');
