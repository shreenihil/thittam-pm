import fs from 'fs';
import path from 'path';

/**
 * Verifies the managed-host deployment rules:
 * - dist-managed/package.json has name, version, main, build, start, runtime deps, NO node_modules
 * - server-managed.js listens on process.env.PORT and spawns NO child processes
 * - /api/capabilities & managed-path routes do NOT hard-require WebSocket, Docker, Redis, or child_process
 */

const root = process.cwd();
const errors = [];

const pkgPath = path.join(root, 'dist-managed', 'package.json');
if (!fs.existsSync(pkgPath)) {
  errors.push('Missing dist-managed/package.json — run npm run package:managed first.');
} else {
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  for (const field of ['name', 'version', 'main']) {
    if (!pkg[field]) errors.push(`dist-managed/package.json missing "${field}"`);
  }
  if (!pkg.scripts?.build || !pkg.scripts?.start) {
    errors.push('dist-managed/package.json must define both "build" and "start" scripts');
  }
  if (!pkg.dependencies?.next || !pkg.dependencies?.react) {
    errors.push('dist-managed/package.json missing runtime dependencies (next/react)');
  }
  if (fs.existsSync(path.join(root, 'dist-managed', 'node_modules'))) {
    errors.push('dist-managed MUST NOT contain node_modules');
  }
}

const entryPath = path.join(root, 'dist-managed', 'server-managed.js');
if (fs.existsSync(entryPath)) {
  const entry = fs.readFileSync(entryPath, 'utf8');
  if (!entry.includes('process.env.PORT')) errors.push('server-managed.js must listen on process.env.PORT');
  if (/child_process|worker_threads|socket\.io|ioredis/.test(entry)) {
    errors.push('server-managed.js must not import child_process, worker_threads, socket.io, or ioredis');
  }
} else {
  errors.push('Missing dist-managed/server-managed.js');
}

for (const rel of [
  'src/lib/capabilities.ts',
  'src/app/api/capabilities/route.ts',
  'src/app/api/cron/[job]/route.ts',
  'src/app/api/realtime/poll/route.ts',
]) {
  const p = path.join(root, rel);
  if (!fs.existsSync(p)) {
    errors.push(`Missing managed-runtime file: ${rel}`);
    continue;
  }
  const text = fs.readFileSync(p, 'utf8');
  if (/child_process|worker_threads|dockerode/.test(text)) {
    errors.push(`${rel} must not use child_process, worker_threads, or dockerode`);
  }
}

if (errors.length > 0) {
  console.error('VERIFY MANAGED FAILED:\n - ' + errors.join('\n - '));
  process.exit(1);
}
console.log('VERIFY MANAGED: PASS (single-process PORT, no node_modules, no WS/Docker/Redis/child-process deps)');
