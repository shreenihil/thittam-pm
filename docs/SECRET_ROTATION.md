# Secret Rotation Runbook

Thittam PM stores zero hardcoded secrets in source code or `docker-compose.yml`.

## Rotating Credentials

1. **Database Password (`POSTGRES_PASSWORD` / `DATABASE_URL`)**
   - Create a secondary DB role or rotate password in secret manager.
   - Update `DATABASE_URL` in runtime environment and perform a rolling restart.
   - Verify `/api/ready` returns `200 OK` with `"database": { "status": "ok" }`.
2. **Object Storage Keys (`S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY`)**
   - Issue a new IAM key pair with least-privilege access to `S3_BUCKET`.
   - Deploy updated secrets, confirm upload/download via `/api/attachments`.
   - Revoke the old key pair.
3. **Redis Password (`REDIS_URL`)**
   - Rotate via Redis ACL/secret manager, update `REDIS_URL`, and restart nodes.
   - Note: rate limiting gracefully falls back to in-memory during brief transitions.
4. **User Sessions**
   - Sessions are stored as opaque 256-bit random tokens in DB. To invalidate all sessions during an incident, truncate the `Session` table (`DELETE FROM "Session";`).
5. **Default/Seed Passwords**
   - Never run `prisma/seed.ts` in production. All new accounts created via `/api/users` receive a cryptographically unique temporary password with `mustResetPassword: true`.
