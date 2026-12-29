import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';

/**
 * Builds a managed-host deployment zip for Hostinger / GoDaddy / cPanel Node.js.
 * Satisfies: top-level package.json (name, version, main, build, start), runtime deps in dependencies,
 * NO node_modules, listens on process.env.PORT.
 */

const root = process.cwd();
const outDir = path.join(root, 'dist-managed');
const zipPath = path.join(root, 'thittam-managed-node.zip');

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const managedPkg = {
  name: pkg.name || 'thittam',
  version: pkg.version || '2.0.0',
  private: true,
  main: 'server-managed.js',
  engines: { node: '>=20.0.0' },
  scripts: {
    build: 'prisma generate && next build',
    start: 'NODE_ENV=production HOST_PROFILE=managed node server-managed.js',
  },
  dependencies: {
    ...pkg.dependencies,
    prisma: pkg.devDependencies?.prisma || '^5.21.0',
  },
};

fs.writeFileSync(path.join(outDir, 'package.json'), JSON.stringify(managedPkg, null, 2));

// Single-process managed HTTP entry (no child processes, no inbound WS requirement, respects PORT)
const entry = `const { createServer } = require('http');
const { parse } = require('url');
const next = require('next');

const port = parseInt(process.env.PORT || '3000', 10);
process.env.HOST_PROFILE = process.env.HOST_PROFILE || 'managed';
const app = next({ dev: false, port });
const handle = app.getRequestHandler();

app.prepare().then(() => {
  const server = createServer((req, res) => {
    const parsedUrl = parse(req.url || '/', true);
    handle(req, res, parsedUrl);
  });
  server.headersTimeout = 65000;
  server.requestTimeout = 115000;
  server.listen(port, () => {
    console.log('Thittam managed Node server listening on PORT ' + port);
  });
});
`;
fs.writeFileSync(path.join(outDir, 'server-managed.js'), entry);

for (const item of ['src', 'prisma', 'public', 'next.config.mjs', 'tsconfig.json', 'tailwind.config.js', 'postcss.config.js', 'providers.json', '.env.example']) {
  const srcPath = path.join(root, item);
  if (fs.existsSync(srcPath)) {
    fs.cpSync(srcPath, path.join(outDir, item), { recursive: true });
  }
}

if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);
execFileSync('zip', ['-rq', zipPath, '.'], { cwd: outDir });
console.log(`MANAGED PACKAGE READY: ${zipPath} (no node_modules included)`);
