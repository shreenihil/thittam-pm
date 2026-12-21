# BUILD_SPEC — Thittam PM Enterprise Production Readiness

> **Note:** `/BUILD_SPEC.md` was not present in the repository when Phase 0 started. Per instructions, this spec was reconstructed without removing any existing capabilities from `README.md`, `AUDIT_REPORT.md`, and the codebase, and extended with **PART 5: ADDITIONS** for large-enterprise readiness.
>
> **Status Legend:** `[x]` done and verified | `[~]` partial or needs improvement | `[ ]` missing | `[!]` wrong or must be redone

---

## PART 1: FOUNDATION & ARCHITECTURE

- [x] Next.js 14 App Router + TypeScript 5 (`package.json`, `tsconfig.json`)
- [x] Prisma ORM with indexed relational schema (`prisma/schema.prisma`)
- [x] SQLite dev DB with seed script (`prisma/dev.db`, `prisma/seed.ts`)
- [x] Baseline TypeScript check passes (`npm run typecheck` exit 0)
- [x] Baseline production build passes (`npm run build` exit 0)
- [x] ESLint non-interactive configuration passes (`.eslintrc.json`, `npm run lint` 0 errors)
- [x] Production multi-stage `Dockerfile` (`Dockerfile`, non-root user + healthcheck)
- [x] `docker-compose.yml` secrets removed & healthchecks added (`docker-compose.yml`)
- [x] `.env.example` complete for enterprise config (`.env.example`)
- [x] Typed environment config validation (`src/lib/env.ts`)
- [x] Structured JSON logger with secret/PII redaction (`src/lib/logger.ts`)
- [x] Health / readiness / status endpoints (`/api/health`, `/api/ready`, `/api/status` 200)
- [x] Graceful server shutdown on SIGTERM/SIGINT (`server.js`)

## PART 2: SECURITY, AUTH & RBAC

- [x] Bcrypt password hashing cost 12 (`src/lib/auth.ts`)
- [x] DB-backed HttpOnly SameSite=Strict sessions (`src/lib/auth.ts`)
- [x] Account lockout after 5 failed attempts (`src/app/api/auth/login/route.ts`)
- [x] Forced password reset flag on first login (`src/app/api/auth/reset-password/route.ts`)
- [x] Password strength check min 10 + blocklist (`src/lib/security.ts`)
- [x] Zero `passwordHash` leaks via `SAFE_USER_SELECT` (`src/lib/safeUser.ts`, 9 API routes)
- [x] `safeTokenEqual` & `verifyCsrfToken` fixed + Origin check (`src/lib/security.ts`, `src/middleware.ts`)
- [x] Hardcoded default password removed from API & UI (`users/route.ts`, `login/page.tsx`)
- [x] `auth/close` revokes DB session & cookie (`src/app/api/auth/close/route.ts`)
- [x] `reset-password` rate-limited + `currentPassword` + reuse check (`auth/reset-password/route.ts`)
- [x] `login` per-email + IP rate limit + email check (`auth/login/route.ts`)
- [x] Configurable session inactivity timeout (`src/lib/auth.ts`, `heartbeat/route.ts`)
- [x] Socket.IO CORS allowlist replaces wildcard (`server.js`)
- [x] Socket `join:project` enforces role-aware access (`server.js`)
- [x] `canApproveProjectFirstStage` HOD dept & delegation scoped (`src/lib/permissions.ts`)
- [x] Middleware adds Permissions-Policy, COOP/CORP, conditional HSTS (`src/middleware.ts`)
- [x] CSP allows `ws: wss:` with frame-ancestors none (`src/middleware.ts`)
- [x] Global search preserves `query` AND excludes externals (`src/app/api/search/route.ts`)
- [x] `activity-log` HOD dept-scoped + safe JSON + pagination (`src/app/api/activity-log/route.ts`)
- [x] `users` HOD escalation guard + CLIENT/CONTRACTOR blocked (`src/app/api/users/route.ts`)
- [x] Attachment upload size/MIME/ext/path-traversal guards (`src/lib/storage.ts`, `attachments/`)
- [x] Attachment download safe `Content-Disposition` + `nosniff` (`attachments/[id]/route.ts`)
- [x] Attachment `DELETE` & orphaned null-`projectId` guard (`attachments/[id]/route.ts`)

## PART 3: CORE PM FEATURES & WORKFLOWS

- [x] Multi-view projects: List, Kanban, Calendar, Gantt, Pipeline (`src/components/projects/`)
- [x] Tasks, subtasks, checklists, dependencies, milestones (`src/app/api/tasks/`, `milestones/`)
- [x] Labels/tags, comments, timeline entries (`src/app/api/labels/`, `comments/`, `timeline/`)
- [x] Built-in & System department lifecycle guardrails (`scripts/verify_built_in_departments.ts` 72/72)
- [x] Two-stage project approval workflow (Team Lead -> HOD/Admin) (`src/app/api/projects/[id]/approve/`)
- [x] Approval delegation model and API (`src/app/api/delegations/route.ts`)
- [x] Support requests & department transfer requests (`src/app/api/support-requests/`, `departments/requests/`)
- [x] Workload view and notifications (`src/app/api/workload/`, `notifications/`)
- [x] Bulk project allowlists, batch cap 100, rate limit (`src/app/api/projects/bulk/route.ts`)
- [x] Project approve/reject state transition & priority checks (`projects/[id]/approve/`, `reject/`)

## PART 4: COLLABORATION, SCALE & INFRA

- [x] Real-time Socket.IO room events & presence (`server.js`, `src/lib/socket-server.ts`)
- [x] Multi-tab logout coordination via BroadcastChannel (`src/components/layout/SecurityProvider.tsx`)
- [x] Bounded rate limiter applied to all business API routes (`src/lib/rateLimit.ts`)
- [x] Optional Redis client with in-memory fallback (`src/lib/redis.ts`)
- [x] Bounded async job queue with retries & fallback (`src/lib/queue.ts`)
- [x] S3-compatible storage adapter with local fallback (`src/lib/storage.ts`)
- [x] PostgreSQL production migration guide (`prisma/postgres/README.md`)

## PART 5: ADDITIONS (ENTERPRISE GAPS)

- [x] CI/CD pipeline (typecheck, lint, tests, build, secret scan) (`.github/workflows/ci.yml`)
- [x] API versioning header & `/api/v1` baseline (`src/app/api/v1/health/route.ts`, `docs/API_VERSIONING.md`)
- [x] Feature flags system with safe defaults (`src/lib/featureFlags.ts`, `/api/feature-flags`)
- [x] GDPR data export & right-to-erasure API (`src/lib/dataRetention.ts`, `/api/admin/gdpr/`)
- [x] Admin impersonation audit trail API (`src/app/api/admin/impersonation/route.ts`)
- [x] Accessibility / WCAG basics (skip link, `#main-content`, viewport) (`src/app/layout.tsx`)
- [x] PWA manifest verified 200 OK (`public/manifest.json`)
- [x] i18n dictionary & locale helper (`src/lib/i18n.ts`)
- [x] DB backup & migration rollback script (`scripts/db_backup_rollback.sh`)
- [x] Load testing harness (`scripts/load_test.ts`)
- [x] Secret rotation & enterprise runbook docs (`docs/SECRET_ROTATION.md`, `docs/ENTERPRISE_RUNBOOK.md`)
- [x] Automated security & RBAC test suite (`scripts/test_security_suite.ts` 18/18)
- [ ] N/A: Native mobile app (iOS/Android) — web-first PWA satisfies enterprise mobile access without separate repos.
- [ ] N/A: Multi-region active-active DB replication — managed at cloud infra layer outside application repo.
