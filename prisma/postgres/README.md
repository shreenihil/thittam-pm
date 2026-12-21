# PostgreSQL Production Migration Guide

Thittam PM runs on SQLite (`file:./dev.db`) for zero-config local development and targets **PostgreSQL 16+** in production.

## Switching to PostgreSQL

1. Update `datasource db` in `prisma/schema.prisma`:
   ```prisma
   datasource db {
     provider = "postgresql"
     url      = env("DATABASE_URL")
   }
   ```
2. Set `DATABASE_URL` in `.env` (never commit secrets):
   ```bash
   DATABASE_URL="postgresql://thittam:<STRONG_PASSWORD>@postgres:5432/thittam_pm?schema=public"
   ```
3. Generate client and apply additive migrations:
   ```bash
   npx prisma generate
   npx prisma migrate deploy
   ```
4. Seed initial data only on fresh environments:
   ```bash
   npm run db:seed
   ```
5. Enable automated backups before every migration using `scripts/db_backup_rollback.sh`.

## Rollback Strategy

- Always prefer additive, backward-compatible migrations (add nullable column -> backfill -> enforce constraint in a subsequent release).
- Before running `prisma migrate deploy`, take a snapshot with `scripts/db_backup_rollback.sh backup`.
- To roll back, restore the pre-migration snapshot with `scripts/db_backup_rollback.sh restore <backup-file>`.
