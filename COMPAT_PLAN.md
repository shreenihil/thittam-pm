# COMPAT_PLAN.md — Universal Compatibility & Performance Audit

> Out of scope: Smartwatches and feature phones (per spec).
> Assumptions: Keep dark theme as default while supporting `prefers-color-scheme` and `forced-colors` safely; use Next.js `14.2.25` + Tailwind `3.4` + existing component library without rewrites; Lighthouse/Playwright checks run against local production build via installed Chrome/Playwright where available.

## Phase 1 Screen × Problem Matrix
| Screen / Layer | Fixed px / `100vh` | Input `<16px` / Tap <44px | Drag/Hover/A11y | Browser / Offline / Perf |
|---|---|---|---|---|
| Global (`layout.tsx`, `globals.css`) | Missing `viewport-fit=cover`, `safe-area-inset-*` | 24 inputs `<16px` (iOS zoom) | Missing `reduced-motion`, `forced-colors`, `contrast`, `@media print`, `<noscript>` | No `browserslist`, no icons, no SW, no `dvh` fallback |
| `ClientLayout.tsx`, `Sidebar.tsx` | `min-h-screen` (`vh`) | Mobile menu/close button hit area | Focus ring & rail/drawer polish | No offline banner or SW update toast |
| `SocketProvider.tsx` | — | — | — | No `online`/`offline`/`visibilitychange` resume; needs WS→polling fallback |
| `SecurityProvider.tsx` | — | — | — | Needs safe BroadcastChannel/storage wrapper |
| `ProjectKanbanView.tsx` | `h-[calc(100vh-180px)]` | Card tap targets | `PointerSensor` only — no keyboard sensor or "Move to…" menu; no scroll-snap | Needs `content-visibility: auto` |
| `PortfolioGanttView` / `TaskGanttView` | `min-w-[850px]`/`800px` | Small links | Needs mobile list fallback (<480px) & sticky col | Pan scroll container `-webkit-overflow-scrolling` |
| `ProjectCalendarView.tsx` | Desktop grid dense | Small nav buttons | Needs compact/agenda readability on phones | Responsive scroll container |
| Auth pages (`/login`, `/signup`, `/setup`, `/accept-invite`, `/verify-email`, `/resend-verification`) | `min-h-screen` | `text-xs` inputs trigger iOS zoom | Need `inputmode`, `enterkeyhint`, `autocomplete`, IME-safe Enter | `localOnlyVault` needs storage quota try/catch |
| `/admin/registration` | Table overflow check | Copy button small | Keyboard/ARIA ok | `navigator.clipboard.writeText` lacks non-HTTPS fallback |
| `/trial` (`TrialWorkspace.tsx`) | Multi-tab wrap ok | Inputs `<16px` on mobile | Scroll-x tab bar | `sessionStorage` safe fallback |
| Hosting (`Dockerfile`, `README.md`) | — | — | — | Add multi-arch build notes (`amd64`/`arm64`), LAN HTTP limits, subpath proxy |

## Implementation Steps (Small Verified Commits)
1. **Global Foundation:** `browserslist` + `postcss.config.js` check; `src/lib/compat.ts` (safe storage, clipboard fallback, feature detection, `Save-Data`, IME helper, `Intl` formatters); `src/app/globals.css` (fluid `clamp()`, `dvh`, safe-area, iOS `16px` input guard, `>=44px` coarse-pointer tap targets, `reduced-motion`, `forced-colors`, `prefers-contrast`, `hover:hover` gating, foldable segments, `print`, TV/wide cap); `src/app/layout.tsx` (`viewport-fit=cover`, icons, Apple meta, `color-scheme`, `<noscript>`).
2. **Offline / PWA / Real-Time Resilience:** `public/icon-192.svg`, `public/icon-512.svg`, `public/sw.js` (app-shell cache, safe update, never caches auth APIs), updated `public/manifest.json`, `src/components/providers/PwaAndNetworkStatus.tsx` (offline banner, SW update prompt, storage warning), harden `SocketProvider.tsx` (`transports: ['websocket','polling']`, `online`/`offline`/`visibilitychange` resume).
3. **Interactive Views & Input Compatibility:** Enhance `ProjectKanbanView.tsx` (`dvh`, scroll-snap, `TouchSensor` + `KeyboardSensor`, accessible "Move to…" menu, `content-visibility: auto`), `admin/registration/page.tsx` (safe clipboard fallback + responsive table), `login/page.tsx` (`inputmode`, `autocomplete`, `enterkeyhint`), `PortfolioGanttView.tsx` & `TaskGanttView.tsx` (sticky col + crisp mobile scroll cues).
4. **Multi-Arch Hosting & Docs:** Add `.github/workflows/docker-multiarch.yml` (or multi-arch `docker buildx` note in `README.md`), update `README.md` with **Compatibility**, low-resource hosting, subpath `BASE_URL`, and LAN non-HTTPS limitations.
5. **Automated Verification:** Add `scripts/playwright_compat_matrix.mjs` (Chromium, Firefox/WebKit check, mobile/tablet/foldable/desktop/ultrawide viewports, zero horizontal overflow, console errors, tap targets, core flow), `scripts/test_compat_suite.ts`, run `typecheck`, `lint`, `test`, `build`, and verify live!
