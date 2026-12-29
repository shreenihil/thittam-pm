# RECOVERY_PLAN.md — Recovery Token, Passphrase Explainer & Easy Self-Hosting

> Assumptions: Reuse `audit.ts`, `mailer.ts`, `rateLimit.ts`, `localOnlyVault.ts`, `ssrf.ts`, `i18n.ts`, `docker-compose.yml`. Use WebCrypto **HKDF-SHA256** for key separation (browser + Node 20+, zero extra deps). Admin recovery policy (`token-only` default vs `token-and-email`) persists in `ActivityLog` cleanly.

## Audit Map (Existing → Extended)
- `prisma/schema.prisma`: Add additive `RecoveryToken` model (`userId @unique`, `verifierHash`, `salt`, `createdAt`, `lastUsedAt`).
- `src/lib/registration/recoveryToken.ts`: Grouped base32 CSPRNG ≥256-bit token + 2-char mod-32 checksum, typo detector, HKDF-SHA256 separation (`verifier` vs `vaultWrapKey`), salted SHA-256 verifier hash, constant-time compare, bundled plain-word passphrase generator.
- `src/lib/i18n.ts`: Add plain-English UX strings for Recovery Token, Passphrase Explainer, and Setup Guide.
- API routes:
  - `GET/POST /api/auth/recovery-token` (status, step-up regenerate, server verifier hash-only storage, audit-logged)
  - `POST /api/auth/forgot-password` (token-only or token+email policy, checksum check, anti-enumeration parity, atomic consume + new token issued, revokes all sessions, emails notice)
  - `POST /api/admin/test-email` (sends SMTP test email + returns status for Settings card)
  - `GET /api/admin/doctor` (checks DB, disk, SMTP, HTTPS, uptime, version; plain-English fix tips)
  - `POST /api/setup/test-connection` (traffic-light backend connection check w/ SSRF guard + friendly fix tips)
- UI pages: `/forgot-password`, `/setup-guide` (per-OS Mac/Win/Linux copy commands, glossary, Connect Backend wizard, IT checklist), Settings → Security Recovery Token panel (integrated in `/profile`), `<PassphraseExplainer />` (3 steps + wordlist generator + practice unlock) wired into `/local`.
- Self-hosting scripts: `start.sh`, `start.bat`, `scripts/install_cloud.sh` (Docker + Caddy auto-HTTPS + generated `.env`), `scripts/doctor.sh`, `Caddyfile`.
- Tests: `scripts/test_recovery_suite.ts` + README sections ("Recovery Token", "Passphrase", "Host it yourself in 10 minutes").
