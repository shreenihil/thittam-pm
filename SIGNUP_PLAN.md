# SIGNUP_PLAN.md — Secure Sign-Up & Registration

## Why Signup Was Missing (Phase 1 Findings)
- **No routes or UI:** Zero `/signup`, `/accept-invite`, `/verify-email`, `/setup`, or `/api/auth/register*` routes exist; only `/login` and admin-only `POST /api/users`.
- **No invite/allowlist/verification models:** `prisma/schema.prisma` lacks invite tokens, email verification tokens, registration settings, approval status, consent timestamps, or hash-chained auth audit logs.
- **No SMTP/mailer or registration adapter layer:** Only file `StorageAdapter` exists; no pluggable auth/registration backend contract (`register`, `verifyEmail`, `consumeInvite`, `resendVerification`).
- **No Owner Setup Wizard:** Fresh installs relied on `prisma/seed.ts` instead of an atomic first-run root-owner flow.
- **No local-only encrypted profile mode:** No WebCrypto AES-256-GCM vault signup flow.

## Architecture & Implementation Plan (Additive, Zero-Regression)
1. **Schema (`prisma/schema.prisma`):** Add nullable/defaulted fields on `User` (`emailVerified`, `approvalStatus`, `termsAcceptedAt`, `privacyAcceptedAt`, `registrationMethod`) and new models: `InviteToken`, `EmailVerificationToken`, `WorkspaceSetting`, `AuthAuditLog` (append-only hash-chained). Existing users keep working (`emailVerified` defaulted via migration/safe backfill — check logic so existing seeded users aren't locked out!).
2. **Core Security (`src/lib/registration/security.ts`):** Email normalization (trim/lowercase, homoglyph rejection, `+alias` policy), disposable domain blocklist, password ≥12 chars + strength meter + optional HIBP k-anonymity, CSPRNG 256-bit SHA-256 hashed tokens (constant-time compare, 24h TTL), optional Turnstile/hCaptcha verification, mailer (`SMTP_*` or dev-console log / prod warning), hash-chained `AuthAuditLog` helper.
3. **Registration Adapter Contract (`src/lib/registration/adapters.ts`):** Define `RegistrationBackendAdapter` (`register`, `verifyEmail`, `consumeInvite`, `resendVerification`) with implementations for SQLite/PostgreSQL/MySQL (Prisma), Supabase (REST), Firebase (Identity Toolkit REST), Custom REST/GraphQL, and client-side `localOnlyVault.ts` (WebCrypto AES-256-GCM + PBKDF2, zero network calls).
4. **API Routes & OpenAPI:**
   - `GET /api/auth/registration-config` (mode, zero-user `needsSetup`, captcha site key, allowlist policy — no secrets)
   - `POST /api/auth/setup` (atomic first-run Owner Wizard; permanently 403 once users > 0)
   - `POST /api/auth/register` (mode-enforced: `invite-only` default / `allowlist` / `open`, anti-enumeration parity, mass-assignment blocked → lowest role `VIEWER` or configured)
   - `POST /api/auth/verify-email`, `POST /api/auth/resend-verification` (anti-enumeration), `GET/POST /api/auth/consume-invite`
   - Admin routes: `GET/POST/DELETE /api/admin/invites`, `GET/PATCH /api/admin/registration-settings`, `GET/POST /api/admin/approval-queue`
   - `docs/openapi-registration.yaml` + `docs/reference-backend-server.js` (zero-dep Node reference server)
5. **UI (matching dark glass Tailwind tokens, WCAG labels, `aria-live`):**
   - `/signup`, `/accept-invite`, `/verify-email`, `/resend-verification`, `/pending-approval`, `/setup`
   - `/admin/registration` (Invite Manager, Allowlist Editor, Mode Selector, Approval Queue, Audit Chain view) + sidebar link for ADMIN
   - Login page mode-aware link ("Sign up" vs "Have an invite?" vs "Set up owner account" on first run) + local-only vault option
6. **Env & Tests:** Update `.env.example`, `README.md` ("Registration & self-hosting"), add `scripts/test_registration_suite.ts` covering all modes, token reuse/expiry/tamper, allowlist bypasses (case, homoglyph, `+alias`), duplicates/races, enumeration parity, mass assignment, rate limiting, first-run lock, local vault crypto, and every adapter.
