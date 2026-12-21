/**
 * Minimal zero-dependency Reference Backend Server implementing docs/openapi-registration.yaml.
 * Run with: node docs/reference-backend-server.js
 * Point Thittam PM to it via:
 *   AUTH_BACKEND_ADAPTER=custom-rest
 *   CUSTOM_AUTH_API_URL=http://127.0.0.1:4100
 */

const http = require('http');
const crypto = require('crypto');

const port = Number.parseInt(process.env.REF_PORT || '4100', 10);
const users = new Map(); // email -> { id, name, passwordHash, verified, role }
const tokens = new Map(); // sha256(raw) -> { email, type, expiresAt, consumed }

const hash = (v) => crypto.createHash('sha256').update(String(v)).digest('hex');
const json = (res, status, data) => {
  res.writeHead(status, { 'Content-Type': 'application/json', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(data));
};
const readBody = (req) => new Promise((resolve) => {
  let buf = '';
  req.on('data', (c) => { buf += c; });
  req.on('end', () => {
    try { resolve(JSON.parse(buf || '{}')); } catch { resolve({}); }
  });
});

http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://localhost:${port}`);
  if (req.method !== 'POST') return json(res, 404, { error: 'Not found' });
  const body = await readBody(req);

  if (url.pathname === '/auth/register') {
    const email = String(body.email || '').trim().toLowerCase();
    if (!email || !body.password || body.password.length < 12) {
      return json(res, 400, { accepted: false, status: 'REJECTED', message: 'Invalid input' });
    }
    if (!users.has(email)) {
      users.set(email, { id: crypto.randomUUID(), name: String(body.name || ''), email, passwordHash: hash(body.password), verified: false, role: 'VIEWER' });
      const raw = crypto.randomBytes(32).toString('base64url');
      tokens.set(hash(raw), { email, type: 'verify', expiresAt: Date.now() + 86400000, consumed: false });
      console.log(`[REF BACKEND] Verify token for ${email}: ${raw}`);
    }
    return json(res, 202, { accepted: true, status: 'PENDING_VERIFICATION', message: 'If eligible, a verification link has been sent.' });
  }

  if (url.pathname === '/auth/verify-email' || url.pathname === '/auth/consume-invite') {
    const rec = tokens.get(hash(body.token || ''));
    if (!rec || rec.consumed || rec.expiresAt < Date.now()) {
      return json(res, 400, { ok: false, message: 'Invalid or expired token.' });
    }
    rec.consumed = true;
    const u = users.get(rec.email);
    if (u) u.verified = true;
    return json(res, 200, { ok: true, message: 'Verified.' });
  }

  if (url.pathname === '/auth/resend-verification') {
    return json(res, 200, { accepted: true, message: 'If an unverified account matches that email, a fresh verification link has been sent.' });
  }

  return json(res, 404, { error: 'Not found' });
}).listen(port, () => console.log(`Reference BYO auth server listening on http://127.0.0.1:${port}`));
