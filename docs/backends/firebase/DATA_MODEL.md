# Firebase (Auth + Firestore) Data-Model Mapping

Firestore has **no SQL joins** and bills **per document read/write/delete**.

## Collection Layout
- `tenants/{tenantId}/projects/{projectId}` — project header + denormalized `memberIds[]`, `status`, `departmentId`, `version`.
- `tenants/{tenantId}/tasks/{taskId}` — task document + denormalized `projectTitle`, `assigneeName`, `boardRank`, `version`.
- `tenants/{tenantId}/calendarEvents/{eventId}` — event + denormalized `attendeeIds[]`, `visibility`, `startAt`, `endAt`, `rrule`.
- `tenants/{tenantId}/aggregates/dashboard` — precomputed KPI counts updated server-side via Cloud Functions / Admin SDK (saves 100s of reads per dashboard load).
- `tenants/{tenantId}/auditLogs/{logId}` — append-only hash-chained logs.

## Custom Claims (Roles & Tenant Isolation)
Set exclusively via server-side Firebase Admin SDK (never from client):
```json
{ "tenantId": "org_acme", "role": "TEAM_LEAD" }
```

## Cost Tips
- Never poll Firestore directly for dashboard counts; listen to `aggregates/dashboard` (1 read instead of N).
- Cap list queries with cursor pagination (`startAfter`, `limit(25)`).
- Always deploy `firestore.rules` and `firestore.indexes.json` together.
