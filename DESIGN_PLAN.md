# DESIGN_PLAN.md — Enterprise Visual Polish & Governance Gaps

> Assumptions: Self-hosted zero-CDN runtime (remove Google Fonts `<link>` tags); retain dark default with separately authored light + high-contrast themes; keep all existing APIs, RBAC, Prisma schema, Trial Mode, Secure Signup, and responsive/compat rules intact without breaking working logic. New enterprise settings persist in `WorkspaceSetting` / `ActivityLog` cleanly without destructive migrations.

## a) Design Debt Audit (Phase 1)
- **External CDN fonts:** `src/app/layout.tsx` loads `Inter` + `JetBrains Mono` from `fonts.googleapis.com` (violates self-host rule & uses banned `Inter`).
- **Banned hue (240–300°):** `#5e6ad2` appears 234× across `src/` and `tailwind.config.js`.
- **Glassmorphism / Glow / Mesh:** 91 uses of `glass-panel`, `glass-card`, `bg-mesh-dark`, `backdrop-blur`, `glow-*` shadows.
- **Shape & elevation:** Soft `rounded-2xl` + heavy drop shadows instead of crisp `2px–6px` technical radii and hairline surface borders.
- **Missing controls:** No density toggle (`compact`/`comfortable`), no light/high-contrast switcher, no workspace accent auto-contrast validator.

## b) Enterprise Gap Table (Before → Target After)
| Capability | Before | Evidence | Action |
|---|---|---|---|
| RBAC (9 roles) & Dept isolation | `[x]` | `src/lib/permissions.ts` | Reuse |
| Registration modes / invites / allowlist / approval | `[x]` | `/admin/registration` | Reuse |
| Hash-chained auth audit log | `[x]` | `src/lib/registration/audit.ts` | Extend w/ export |
| GDPR export & erasure APIs | `[x]` | `/api/admin/gdpr/*` | Reuse |
| Health / ready / status APIs | `[x]` | `/api/health`, `/ready`, `/status` | Reuse |
| Command palette (`Ctrl/Cmd+K`) | `[~]` | `GlobalSearchModal.tsx` | Reuse |
| Role-based home screens | `[~]` | `/dashboard` | Enhance summary |
| Audit log CSV/JSON export & SIEM config | `[ ]` | Missing | Build `/api/admin/audit-export` |
| SSO (SAML/OIDC) / SCIM / MFA / IP allowlist UI | `[ ]` | Missing | Build `/admin/enterprise` + API |
| Data retention / legal hold / residency / integrations | `[ ]` | Missing | Build `/admin/enterprise` |
| Per-workspace branding + WCAG contrast check | `[ ]` | Missing | Build `src/lib/theme.ts` + UI |
| Jira / Asana / Trello / CSV import w/ dry-run | `[ ]` | Missing | Build `/api/admin/import` + UI |
| `/trust` (SOC 2 / ISO 27001 controls map, RPO/RTO, AI) | `[ ]` | Missing | Build `src/app/trust/page.tsx` |
| `/accessibility` (WCAG 2.2 AA & VPAT template) | `[ ]` | Missing | Build `src/app/accessibility/page.tsx` |
| Design tokens (3-tier OKLCH) & DTCG JSON | `[ ]` | Missing | Build `tokens.css` + `tokens.dtcg.json` |
| Automated token & enterprise test suite | `[ ]` | Missing | Build `audit_design_tokens.mjs` + `test_enterprise_suite.ts` |

*(Counts Before: `[x]` 5 | `[~]` 2 | `[ ]` 9 — After Target: `[x]` 16 | `[~]` 0 | `[ ]` 0)*
