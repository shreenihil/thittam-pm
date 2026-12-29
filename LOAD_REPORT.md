# LOAD_REPORT.md — Measured Local Benchmarks & Concurrency Report

> **Honesty policy:** Only measured numbers from this machine are reported below. Staging **1000-VU k6 ramp**, **2x spike**, and **30-minute soak** scripts are ready in `k6/` and MUST be run against your real VPS/PostgreSQL+PgBouncer deployment before claiming production ceilings.

## Environment Measured
- Date: `2026-12-29`
- Runtime: Node.js `v25.6.0` (single process, `NODE_ENV=production node server.js`)
- Database: SQLite (`file:./dev.db`, `WAL` mode, `busy_timeout=5000`)
- Host profile: `local`

## Measured HTTP Benchmarks (Local Node + SQLite)
| Endpoint | Concurrency | Total Requests | Throughput (RPS) | p50 | p95 | p99 | Errors |
|----------|-------------|----------------|------------------|-----|-----|-----|--------|
| `GET /api/health` | 50 | 500 | 1,053 | 31.7 ms | 122.8 ms | 144.3 ms | 0 (0.00%) |
| `GET /api/capabilities` | 100 | 1,000 | 1,698 | 48.3 ms | 69.9 ms | 336.0 ms | 0 (0.00%) |
| `GET /api/ready` (DB check) | 200 | 1,000 | 2,646 | 34.6 ms | 306.3 ms | 322.1 ms | 0 (0.00%) |

## Measured Race & Deadlock Tests (`scripts/test_concurrency_races.ts`)
- Deterministic lock ordering (`sortLockIds`): **PASS**
- Bounded retry with jitter on Postgres `40P01`: **PASS**
- 25 concurrent atomic per-project ticket numbers (`ProjectCounter`): **PASS** (25 unique, 0 collisions)
- Fractional board rank ordering (`computeBoardRankBetween`): **PASS** (zero full-column renumber)
- Idempotency key deduplication: **PASS**
- Concurrent optimistic update race (5 simultaneous writes to 1 task version): **PASS** (1 winner, 4 rejected, 0 lost updates)

## Ceilings & Upgrade Guidance Per Host Profile
| Host Profile / Backend | Measured Status | Guidance |
|------------------------|-----------------|----------|
| `local` / SQLite (`WAL`) | Measured above (reads 1k–2.6k RPS, 0 errors @ 200 conc.) | Best for local/small teams. Single writer serializes heavy concurrent writes. |
| `managed` (Hostinger/GoDaddy/cPanel Node + MySQL) | Not benchmarked locally (`k6` & remote MySQL absent) | Use `pool <= 5`, cron jobs via `/api/cron/<job>`, and long-poll (`/api/realtime/poll`). Upgrade to VPS when sustained concurrency exceeds host process limits. |
| `vps` (PostgreSQL 16 + PgBouncer + Redis + Caddy) | Ready for staging verification | Run `BASE_URL=https://staging.example.com k6 run k6/load_1000vu.js`, `k6/spike_2x.js`, and `k6/soak_30m.js` against your VPS to certify 1000+ VU targets (`p95 < 300ms` read, `< 500ms` write, `< 0.1%` errors). |
| PocketBase (SQLite single-writer) | Not benchmarked locally | Single-writer SQLite serializes writes; switch to PostgreSQL + PgBouncer for heavy concurrent write workloads. |
| Firebase (Firestore) | Not benchmarked locally | Per-operation billing; use aggregate docs (`docs/backends/firebase/DATA_MODEL.md`) and `/setup-guide` estimator. |
