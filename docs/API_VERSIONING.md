# API Versioning Policy

- Every `/api/*` response includes header `X-API-Version: 1`.
- Versioned endpoints live under `/api/v1/*` (baseline: `/api/v1/health`).
- Breaking payload or auth changes must be introduced under `/api/v2/*` with at least 90 days of dual-running deprecation notice (`Deprecation: true` and `Sunset` headers).
- Additive, backward-compatible fields may be added to `v1` without bumping the major version.
