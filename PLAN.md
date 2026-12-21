# PLAN — Thittam PM Enterprise Hardening

## Baseline Results (Phase 0)
- **Branch:** `hardening` (from `main` at `a2bef54`)
- **Typecheck (`npx tsc --noEmit`):** PASS (exit 0)
- **Build (`npm run build`):** PASS (exit 0)
- **Lint (`npm run lint`):** BLOCKED — interactive ESLint wizard (no `.eslintrc.json`)
- **Existing Tests (`scripts/verify_built_in_departments.ts`):** PASS (72 / 72)

## Key Assumptions
1. `/BUILD_SPEC.md` was absent at start; reconstructed from `README.md`, `AUDIT_REPORT.md`, codebase audit, and prompt requirements.
2. Keeping SQLite as default local dev DB so the app runs zero-config; PostgreSQL migration/Docker setup is fully documented and configured via env vars.
3. No destructive schema changes: all additions use existing Prisma models (`ActivityLog`, `Session`, `User`, etc.) or optional env-driven adapters so local DB data remains intact.
4. `INACTIVITY_TIMEOUT_MS` defaults to `30 * 60 * 1000` (30 min) via `SESSION_INACTIVITY_MS` env var so enterprise backgrounded tabs don't drop sessions spuriously while strict deployments can configure lower values (e.g. `30000`).
5. User creation generates a cryptographically random temporary password (returned once to Admin/HR, with `mustResetPassword: true`), removing hardcoded `thittam123` from API routes and login UI (configurable opt-in `NEXT_PUBLIC_SHOW_DEMO_HINT=true` for local demos).
6. First-run onboarding: existing app uses `prisma/seed.ts` + forced password reset; we also ensure `/api/health` and `/api/auth/setup` status cleanly report initialization state without exposing secrets.

## Execution Batches (Ordered by Dependency)

### Batch 1 — Foundation & Tooling
- `.eslintrc.json` (non-interactive ESLint config)
- `Dockerfile` (multi-stage Next.js + custom `server.js` build)
- `docker-compose.yml` (env vars, no hardcoded secrets, healthchecks, optional Redis/MinIO profiles)
- `.env.example` (complete enterprise env documentation)
- `src/lib/env.ts` (typed env loader & prod safety checks)
- `src/lib/logger.ts` (structured JSON logger with secret/PII redaction)
- `src/app/api/health/route.ts`, `src/app/api/ready/route.ts`, `src/app/api/status/route.ts`

### Batch 2 — Security, Auth & Data Protection
- `src/lib/safeUser.ts` (`SAFE_USER_SELECT` + `sanitizeUser`)
- Fix `passwordHash`/`lockoutUntil`/`failedLoginAttempts` leaks in `tasks/`, `projects/`, `attachments/`, `users/`
- Fix `src/lib/security.ts` (`timingSafeEqual` length bug, `verifyOrigin`, safe filename, safe JSON parse, CSV formula neutralization)
- Fix `src/middleware.ts` (`Permissions-Policy`, `X-Request-Id`, `X-API-Version`, COOP/CORP, conditional HSTS, WS-safe CSP)
- Fix `server.js` (CORS allowlist, role-aware `join:project`, graceful shutdown)
- Fix `src/lib/auth.ts`, `heartbeat/route.ts`, `close/route.ts`, `login/route.ts`, `reset-password/route.ts`
- Fix `src/lib/permissions.ts` (`canApproveProjectFirstStage` HOD dept & delegation scoping)
- Remove hardcoded `thittam123` from `users/route.ts` & `login/page.tsx` (generate random temp password)

### Batch 3 — Attachments, Search & Route Authorization
- `src/lib/storage.ts` (S3-compatible adapter with graceful local fallback, MIME/ext allowlist, max size, path traversal guard)
- Harden `src/app/api/attachments/route.ts` & `[id]/route.ts` (add `DELETE`, orphaned access guard, safe headers)
- Fix `src/app/api/search/route.ts` (`AND` search + access filters; exclude `CLIENT`/`CONTRACTOR`)
- Fix `src/app/api/activity-log/route.ts` (HOD dept scoping, safe JSON parse, pagination, filtering)
- Fix `src/app/api/users/route.ts` (HOD role-escalation/dept checks, block `CLIENT`/`CONTRACTOR` directory dump, email/capacity validation, `requestedBy` leak)
- Fix `src/app/api/projects/bulk/route.ts` & `approve/route.ts` & `reject/route.ts` (allowlists, batch cap, state transitions, priority validation)

### Batch 4 — Scale, Rate Limiting, Queues, Feature Flags & GDPR
- `src/lib/redis.ts` (optional Redis RESP client with graceful in-memory fallback)
- Upgrade `src/lib/rateLimit.ts` (bounded Map cap + optional Redis sync helper)
- Apply rate limiting to all remaining unguarded API routes
- `src/lib/queue.ts` (bounded async job queue with retry & graceful fallback)
- `src/lib/featureFlags.ts` + `src/app/api/feature-flags/route.ts`
- `src/lib/dataRetention.ts` + `src/app/api/admin/gdpr/export/route.ts` + `src/app/api/admin/gdpr/erasure/route.ts`

### Batch 5 — Enterprise Additions (CI/CD, Versioning, Impersonation, PWA, A11y, i18n, Runbooks)
- `src/app/api/v1/health/route.ts` & `docs/API_VERSIONING.md`
- `src/app/api/admin/impersonation/route.ts` (strictly audited, ADMIN-only, non-ADMIN target)
- `.github/workflows/ci.yml`
- `public/manifest.json` + accessibility/skip-link/viewport in `src/app/layout.tsx`
- `src/lib/i18n.ts`
- `prisma/postgres/README.md` + `scripts/db_backup_rollback.sh`
- `scripts/load_test.ts`
- `docs/SECRET_ROTATION.md` + `docs/ENTERPRISE_RUNBOOK.md`

### Batch 6 — Tests & Final Verification
- `scripts/test_security_suite.ts` (unit + integration checks for RBAC, leaks, CSRF, Origin, storage, search, rate limit, GDPR, flags, i18n)
- Update `package.json` scripts (`typecheck`, `test`, `test:security`, `test:departments`)
- Run full `tsc`, `lint`, `build`, test suites, secret scan, and live smoke tests
