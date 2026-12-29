# MASTER_PLAN.md — Consolidated Upgrade (A–F + Sweep)

> Assumptions: Reuse existing auth/RBAC/vault/mailer/audit/tokens/i18n. `k6` binary is absent locally, so real Node HTTP concurrency benchmarks + `k6/` scripts are shipped and `LOAD_REPORT.md` reports ONLY measured local numbers (explicitly stating VPS/k6 staging checks remain for operator). SQLite dev DB is active; MySQL/PG SQL paths are coded and verified via unit/syntax checks where remote servers aren't running locally.

## Phase 1 Audit (`[x]` done | `[~]` partial | `[ ]` missing | `[!]` needs redo)

### A. Host-Aware Deployment
- `[ ]` `HOST_PROFILE` + `GET /api/capabilities` runtime detection
- `[ ]` Managed Node profile: cursor long-poll (`<=25s`), DB-backed job queue, `/api/cron/<job>`
- `[ ]` `npm run package:managed` + `npm run verify:managed`
- `[ ]` `npm run package:static` (`dist/`, `.htaccess`, editable `config.json`, validator)
- `[~]` VPS `docker-compose.yml` (has app/pg/redis/minio/caddy; add PgBouncer + `ulimit nofile 65536`)
- `[x]` Local `start.sh` / `start.bat` + `scripts/doctor.sh`

### B. Pluggable Backends (incl. Firebase, Supabase, Appwrite, PocketBase)
- `[~]` `src/lib/registration/adapters.ts` (auth-only; add capability flags + shared conformance suite)
- `[ ]` Appwrite & PocketBase adapters + WAL/busy_timeout ceiling notes
- `[ ]` Supabase migration + RLS policy pack + pause warning
- `[ ]` Firebase `firestore.rules`, `firestore.indexes.json`, denormalized mapping & cost estimator
- `[ ]` Build-time client bundle secret scanner (`scripts/scan_client_secrets.mjs`)
- `[x]` Local→server migration tool (`src/lib/registration/migration.ts`, `/api/migration`)

### C. Guided Onboarding ("Setup & Hosting Guide")
- `[~]` `/setup-guide` (exists; upgrade to read `providers.json` + 5-step decision helper + comparison + cron lines + Capacity & Health card + realtime/limited banner)

### D. Curated Themes (OKLCH, outside 240–300°)
- `[~]` `src/styles/tokens.css` & `src/lib/theme.ts` (only 1 hue; expand to 8 themes × light/dark/high-contrast + custom accent + system preference + WCAG AA contrast script + colorblind-safe chart palette)

### E. 1000+ Concurrent Users, Zero Deadlock/Lost Update
- `[~]` `Task.version` & `Project.version` exist; SQLite WAL set; add ordered lock helper, retry w/ jitter, atomic `ProjectCounter`, fractional board rank, `IdempotencyKey`, `JobQueueItem`, ETag/304, `/api/metrics`, load shedding
- `[~]` Realtime ladder (`SocketProvider` WS→polling; add SSE + jittered cursor long-poll + bus)
- `[ ]` `k6/` scripts + race/chaos tests + measured `LOAD_REPORT.md`

### F. Unified Full Calendar
- `[ ]` Prisma calendar models (`CalendarEvent`, `CalendarAttendee`, `CalendarReminder`, `CalendarFeedToken`, `CalendarAnnouncementAck`, `ExternalCalendarSub`)
- `[ ]` RFC 5545 RRULE/EXDATE/RECURRENCE-ID expansion (DST + cross-TZ)
- `[ ]` Free/busy, RSVP, conflict warnings, working hours, idempotent reminders & escalation
- `[ ]` Revocable ICS feeds, ICS import, email `.ics` (`METHOD`/`SEQUENCE`), env-gated Google/Outlook/CalDAV hooks
- `[ ]` `/calendar` UI (month/week/day/agenda/team timeline/mobile agenda, filters, heatmap, inline create)
- `[ ]` Calendar test suite

### G. BUILD_SPEC.md Sweep
- `[x]` 66/66 applicable items already `[x]` (2 justified N/A: native mobile app, multi-region active-active DB)
