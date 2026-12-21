# Enterprise Deployment & Operations Runbook

## SLO / SLA Targets
- **Availability:** 99.9% monthly uptime (monitored via `/api/status` and `/api/health`)
- **Readiness Gate:** `/api/ready` (verifies database ping, storage backend, Redis config)
- **Latency Target:** p95 < 250ms for standard API reads under expected load

## Local Development (Zero External Dependencies)
```bash
cp .env.example .env
npm ci
npx prisma db push
npm run db:seed
npm run dev
```

## Production Docker Compose
```bash
cp .env.example .env
# Populate DATABASE_URL, POSTGRES_PASSWORD, ALLOWED_ORIGINS, and FORCE_HSTS=true (behind TLS)
docker compose up -d --build
# Optional scale profile (adds Redis + MinIO S3):
docker compose --profile scale up -d --build
```

## Verification Before Release
```bash
npx tsc --noEmit
npm run lint
npm run test:security
npm run test:departments
npm run build
```

## Incident & Compliance
- **GDPR Export:** `GET /api/admin/gdpr/export` (self-service or Admin)
- **GDPR Erasure:** `POST /api/admin/gdpr/erasure` (Admin-only, requires `{ userId, confirm: true }`, preserves referential integrity and logs to `ActivityLog`)
- **Impersonation Audit:** `GET/POST /api/admin/impersonation` (Admin-only, non-Admin target, mandatory reason)
- **Backups:** `./scripts/db_backup_rollback.sh backup` before every schema migration
