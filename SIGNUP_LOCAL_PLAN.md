# SIGNUP_LOCAL_PLAN.md — Local-First Sign-Up & Backend Migration

> Assumptions: Extend existing `feat/secure-signup` implementation (zero duplication). PBKDF2-SHA256 at **600,000 iterations** is used in WebCrypto (works natively in Node 20+ and all modern browsers with zero WASM bundle risk). Existing Prisma schema needs no destructive edits; migration idempotency & audit trail reuse `ActivityLog` and hash-chained `AuthAuditLog`.

## Phase 1 Audit Findings (Why Local Sign-Up Was Incomplete)
- **Already present (reused):** `/api/auth/{registration-config,setup,register,verify-email,resend-verification,consume-invite}`, `Prisma/Supabase/Firebase/Custom REST/GraphQL` adapters, `/signup`, `/setup`, `/accept-invite`, `/verify-email`, `/resend-verification`, `/pending-approval`, `/admin/registration`, `docs/openapi-registration.yaml`, `docs/reference-backend-server.js`.
- **Missing local-first gaps:**
  - `src/lib/registration/localOnlyVault.ts` used PBKDF2 310k with a single blob and lacked recovery key, key-check blob, per-record IV, multi-profile storage, unlock backoff, wipe-after-N, auto-lock, UUIDv7, and export/import archive.
  - No public `/api/auth/config` alias.
  - No SSRF-safe backend URL validator (`ssrf.ts`).
  - No resumable, idempotent, checksum-verified Local → Server migration engine (`migration.ts`, `/api/migration`) with dry-run, conflict rules, and privilege-escalation immunity.
  - No dedicated `/local` unlock/profile/recovery/migration UI.

## Implementation Plan (Small Verified Commits)
1. **Local Vault v2 + UUIDv7 + SSRF guard:** Upgrade `localOnlyVault.ts` (PBKDF2 600k, AES-256-GCM DEK wrapped by both passphrase and one-time recovery key, per-record IV, backoff, optional wipe-after-N, multi-profile, encrypted export/import, key zeroing on lock) + `src/lib/registration/ssrf.ts` + `src/app/api/auth/config/route.ts`.
2. **Migration Engine & Server Endpoint:** `src/lib/registration/migration.ts` + `src/app/api/migration/route.ts` (dry-run, chunked, idempotency key, SHA-256 checksum, conflict rules, ignores client `role`/`isAdmin`/`workspaceOwner`, audit-logged) + update `docs/openapi-registration.yaml` & `.env.example`.
3. **Local Vault & Migration UI:** `src/app/(auth)/local/page.tsx` (create profile, one-time recovery key copy/download + "I saved it" gate, unlock w/ backoff, switcher, export/import, auto-lock, connect backend + migrate wizard) + mode/local indicator in `RegistrationModeLink.tsx`.
4. **Tests & Docs:** `scripts/test_local_signup_suite.ts` + add `test:local-signup` to `package.json` + update `README.md` ("Local sign-up & connecting your backend").
