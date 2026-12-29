import fs from 'fs';
import path from 'path';

/**
 * Builds a static-host bundle (cPanel shared hosting / Netlify / S3 / any file host)
 * with .htaccess (SPA rewrite + security headers + caching), editable config.json, and validator.html.
 */

const root = process.cwd();
const outDir = path.join(root, 'dist-static');

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const configJson = {
  backendUrl: 'https://api.yourcompany.com',
  adapter: 'built-in',
  publicAnonKey: '',
  realtimeTransport: 'long-poll',
  theme: 'harbor',
  note: 'Edit backendUrl after uploading to public_html. NEVER place service/admin secret keys in this file.',
};
fs.writeFileSync(path.join(outDir, 'config.json'), JSON.stringify(configJson, null, 2));

const htaccess = `<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteBase /
  RewriteRule ^index\\.html$ - [L]
  RewriteCond %{REQUEST_FILENAME} !-f
  RewriteCond %{REQUEST_FILENAME} !-d
  RewriteRule . /index.html [L]
</IfModule>

<IfModule mod_headers.c>
  Header always set X-Content-Type-Options "nosniff"
  Header always set X-Frame-Options "DENY"
  Header always set Referrer-Policy "strict-origin-when-cross-origin"
  Header always set Permissions-Policy "camera=(), microphone=(), geolocation=()"
  <FilesMatch "\\.(js|css|svg|png|woff2)$">
    Header set Cache-Control "public, max-age=31536000, immutable"
  </FilesMatch>
  <FilesMatch "^(config\\.json|index\\.html)$">
    Header set Cache-Control "no-cache, no-store, must-revalidate"
  </FilesMatch>
</IfModule>
`;
fs.writeFileSync(path.join(outDir, '.htaccess'), htaccess);

const validatorHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Thittam Static Config Validator</title>
  <style>
    body { font-family: system-ui, sans-serif; max-width: 640px; margin: 2rem auto; padding: 0 1rem; background: #0f1719; color: #eef5f5; }
    pre { background: #162226; padding: 1rem; border-radius: 6px; overflow: auto; }
    .ok { color: #34d399; } .fail { color: #f87171; }
  </style>
</head>
<body>
  <h1>Thittam Static Config Validator</h1>
  <p>Checks your editable <code>config.json</code> and confirms no secret keys are exposed.</p>
  <div id="out">Checking...</div>
  <script>
    fetch('./config.json', { cache: 'no-store' })
      .then(r => r.json())
      .then(async cfg => {
        const checks = [];
        const okUrl = /^https:\\/\\//.test(cfg.backendUrl || '') || /^http:\\/\\/localhost/.test(cfg.backendUrl || '');
        checks.push((okUrl ? 'PASS' : 'FAIL') + ' backendUrl uses HTTPS (or localhost)');
        const hasSecret = /service_role|private_key|secret|admin_key/i.test(JSON.stringify(cfg));
        checks.push((!hasSecret ? 'PASS' : 'FAIL') + ' No secret/admin keys found in config.json');
        let reach = 'SKIP';
        if (okUrl) {
          try {
            const res = await fetch(cfg.backendUrl.replace(/\\/$/, '') + '/api/health');
            reach = res.ok ? 'PASS' : 'FAIL (' + res.status + ')';
          } catch { reach = 'FAIL (CORS or unreachable)'; }
        }
        checks.push(reach + ' Backend /api/health reachable');
        document.getElementById('out').innerHTML = '<pre>' + checks.join('\\n') + '</pre>';
      })
      .catch(() => { document.getElementById('out').innerHTML = '<p class="fail">Could not load config.json</p>'; });
  </script>
</body>
</html>
`;
fs.writeFileSync(path.join(outDir, 'validator.html'), validatorHtml);
fs.writeFileSync(path.join(outDir, 'index.html'), validatorHtml);

const pub = path.join(root, 'public');
if (fs.existsSync(pub)) fs.cpSync(pub, path.join(outDir, 'public'), { recursive: true });

console.log(`STATIC PACKAGE READY: ${outDir} (.htaccess, config.json, validator.html)`);
