# BUILD_SPEC — Thittam PM Enterprise Production Readiness

> **Note:** `/BUILD_SPEC.md` was not present in the repository when Phase 0 started. Per instructions, this spec was reconstructed without removing any existing capabilities from `README.md`, `AUDIT_REPORT.md`, and the codebase, and extended with **PART 5: ADDITIONS** for large-enterprise readiness.
>
> **Status Legend:** `[x]` done and verified | `[~]` partial or needs improvement | `[ ]` missing | `[!]` wrong or must be redone

---

## PART 1: FOUNDATION & ARCHITECTURE

- [x] Next.js 14 App Router + TypeScript 5 (`package.json`, `tsconfig.json`)
- [x] Prisma ORM with indexed relational schema (`prisma/schema.prisma`)
- [x] SQLite dev DB with seed script (`prisma/dev.db`, `prisma/seed.ts`)
- [x] Baseline TypeScript check passes (`npx tsc --noEmit` exit 0)
- [x] Baseline production build passes (`npm run build` exit 0)
- [!] ESLint non-interactive configuration missing (no `.eslintrc.json`; prompts)
- [ ] Production `Dockerfile` missing (`docker-compose.yml` references `build: .`)
- [!] `docker-compose.yml` contains hardcoded secrets (`docker-compose.yml` lines 9-10, 22)
- [~] `.env.example` incomplete for enterprise config (`.env.example` missing Redis/S3/CORS)
- [ ] Typed environment config validation missing (`src/lib/env.ts` absent)
- [ ] Structured JSON logger with redaction missing (`src/lib/logger.ts` absent)
- [ ] Health / readiness / status endpoints missing (no `/api/health`, `/api/ready`, `/api/status`)
- [~] Graceful server shutdown missing (`server.js` lacks SIGTERM/SIGINT cleanup)

## PART 2: SECURITY, AUTH & RBAC

- [x] Bcrypt password hashing cost 12 (`src/lib/auth.ts`)
- [x] DB-backed HttpOnly SameSite=Strict sessions (`src/lib/auth.ts`)
- [x] Account lockout after 5 failed attempts (`src/app/api/auth/login/route.ts`)
- [x] Forced password reset flag on first login (`src/app/api/auth/reset-password/route.ts`)
- [x] Password strength check min 10 + blocklist (`src/lib/security.ts`)
- [!] CRITICAL: `passwordHash` leaked via `include: *: true` (`tasks/`, `projects/`, `attachments/`, `users/`)
- [!] `verifyCsrfToken` unused + length-mismatch crash (`src/lib/security.ts`)
- [!] Hardcoded default password `thittam123` in API & UI (`src/app/api/users/route.ts`, `login/page.tsx`)
- [!] `auth/close` route is a no-op (`src/app/api/auth/close/route.ts`)
- [~] `reset-password` lacks rate limit & currentPassword check (`src/app/api/auth/reset-password/route.ts`)
- [~] `login` lacks per-email rate limit & normalization check (`src/app/api/auth/login/route.ts`)
- [~] Session inactivity timeout hardcoded 30s (`src/lib/auth.ts`, `heartbeat/route.ts`)
- [!] Socket.IO `cors: origin '*'` with credentials (`server.js`)
- [!] Socket `join:project` skips role-specific rules (`server.js`)
- [!] `canApproveProjectFirstStage` skips HOD dept & delegation scope (`src/lib/permissions.ts`)
- [~] Middleware headers miss Permissions-Policy & force HSTS on HTTP (`src/middleware.ts`)
- [~] CSP `connect-src 'self'` blocks explicit WS origins (`src/middleware.ts`)
- [!] Global search wipes out `query` filter for staff (`src/app/api/search/route.ts`)
- [!] `activity-log` exposes all depts to HOD + unsafe JSON.parse (`src/app/api/activity-log/route.ts`)
- [~] `users` route lacks HOD role-escalation check & CLIENT/CONTRACTOR block (`src/app/api/users/route.ts`)
- [!] Attachment upload has no size limit, MIME allowlist, or path guard (`src/app/api/attachments/`)
- [!] Attachment download serves `inline` + unescaped filename (`src/app/api/attachments/[id]/route.ts`)
- [~] Attachment route lacks DELETE & orphaned null-projectId guard (`src/app/api/attachments/`)

## PART 3: CORE PM FEATURES & WORKFLOWS

- [x] Multi-view projects: List, Kanban, Calendar, Gantt, Pipeline (`src/components/projects/`)
- [x] Tasks, subtasks, checklists, dependencies, milestones (`src/app/api/tasks/`, `milestones/`)
- [x] Labels/tags, comments, timeline entries (`src/app/api/labels/`, `comments/`, `timeline/`)
- [x] Built-in & System department lifecycle guardrails (`scripts/verify_built_in_departments.ts` 72/72)
- [x] Two-stage project approval workflow (Team Lead -> HOD/Admin) (`src/app/api/projects/[id]/approve/`)
- [x] Approval delegation model and API (`src/app/api/delegations/route.ts`)
- [x] Support requests & department transfer requests (`src/app/api/support-requests/`, `departments/requests/`)
- [x] Workload view and notifications (`src/app/api/workload/`, `notifications/`)
- [~] Bulk project operations lack allowlist, batch limit, rate limit (`src/app/api/projects/bulk/route.ts`)
- [~] Project approve/reject lack state transition & priority validation (`src/app/api/projects/[id]/`)

## PART 4: COLLABORATION, SCALE & INFRA

- [x] Real-time Socket.IO room events & presence (`server.js`, `src/lib/socket-server.ts`)
- [x] Multi-tab logout coordination via BroadcastChannel (`src/components/layout/SecurityProvider.tsx`)
- [~] Rate limiter is in-memory only & missing on 28 API routes (`src/lib/rateLimit.ts`)
- [ ] Optional Redis client with in-memory fallback missing (`src/lib/redis.ts` absent)
- [ ] Async job queue abstraction with fallback missing (`src/lib/queue.ts` absent)
- [ ] S3-compatible object storage adapter with local fallback missing (`src/lib/storage.ts` absent)
- [ ] PostgreSQL production migration guide missing (`prisma/postgres/README.md` absent)

## PART 5: ADDITIONS (ENTERPRISE GAPS)

- [ ] CI/CD pipeline missing (no `.github/workflows/ci.yml`)
- [ ] API versioning header & `/api/v1` baseline missing (`src/app/api/v1/health/route.ts`)
- [ ] Feature flags system with safe defaults missing (`src/lib/featureFlags.ts`)
- [ ] GDPR data export & right-to-erasure API missing (`src/app/api/admin/gdpr/`)
- [ ] Admin impersonation audit trail API missing (`src/app/api/admin/impersonation/route.ts`)
- [ ] Accessibility / WCAG basics (skip link, manifest, viewport) (`src/app/layout.tsx`)
- [ ] PWA manifest missing (`public/manifest.json` absent)
- [ ] i18n dictionary & locale helper missing (`src/lib/i18n.ts` absent)
- [ ] DB backup & migration rollback script missing (`scripts/db_backup_rollback.sh`)
- [ ] Load testing harness missing (`scripts/load_test.ts`)
- [ ] Secret rotation & enterprise runbook docs missing (`docs/SECRET_ROTATION.md`, `docs/ENTERPRISE_RUNBOOK.md`)
- [ ] Comprehensive automated security & permission test suite missing (`scripts/test_security_suite.ts`)
- [ ] N/A: Native mobile app (iOS/Android) — web-first PWA satisfies enterprise mobile access without separate repos.
- [ ] N/A: Multi-region active-active DB replication — managed at cloud infra layer outside application repo.
