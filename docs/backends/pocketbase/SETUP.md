# PocketBase Backend Setup (SQLite Single-Writer)

PocketBase stores all data in SQLite with **WAL mode** enabled and a **single writer connection**.
- Recommended `busy_timeout`: `5000ms` (configured in PocketBase settings/PRAGMA).
- Thittam's `PocketBaseBackendAdapter` serializes writes per process to prevent `SQLITE_BUSY` storms.
- **Ceiling:** ideal for small-to-medium teams. See `LOAD_REPORT.md` for measured local SQLite concurrency numbers; upgrade to PostgreSQL + PgBouncer (`HOST_PROFILE=vps`) for 1000+ concurrent active users.
