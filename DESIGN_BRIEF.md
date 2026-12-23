# DESIGN_BRIEF.md — Thittam PM Enterprise Design Direction

**Direction:** *Calm, dense, trustworthy data tool* — receding neutral chrome, disciplined tabular grids, color reserved strictly for meaning (status, priority, action, error). Zero brand imitation.

## 1. Color System (OKLCH, Brand Hue `185°` Mineral Teal)
- Outside 240–300° violet zone. No purple/blue-violet gradients, no glow, no glassmorphism.
- **3-Tier Tokens (`primitive → semantic → component`):** `src/styles/tokens.css` + `tokens.dtcg.json`.
- **Dark theme (default):** deep teal-tinted slate canvas `oklch(0.14 0.008 200)`, elevated surface `oklch(0.18 0.009 200)`, hairline border `oklch(0.28 0.01 200)`, primary accent `oklch(0.64 0.12 185)`.
- **Light theme:** crisp mineral paper `oklch(0.985 0.004 200)`, surface `oklch(1 0 0)`, border `oklch(0.88 0.008 200)`, primary accent `oklch(0.46 0.11 185)`.
- **High-contrast theme:** pure surface polarity with `2px` borders and AAA text contrast.
- **Semantic status only:** success (`155°`), warning (`75°`), danger (`25°`), info (`210°`).

## 2. Typography (Self-Hosted, Zero External CDNs)
- Display / Body: characterful grotesque/humanist stack (`'Avenir Next', 'Segoe UI', 'Noto Sans', 'Liberation Sans', sans-serif`) — rejects Inter, Roboto, Arial, Space Grotesk, and external CDNs.
- Mono (IDs, hashes, code): `'SFMono-Regular', 'Cascadia Mono', 'Noto Sans Mono', monospace`.
- Scale: 5 compact sizes (`0.75rem` / `0.8125rem` / `0.9375rem` / `1.25rem` / `1.625rem`), max 3 weights per screen (`400`/`500`/`600`), `font-variant-numeric: tabular-nums` on all numeric data, 4-level text hierarchy (`primary`/`secondary`/`muted`/`faint`).

## 3. Space, Shape, Elevation, Motion & Voice
- **4px base scale:** `4 / 8 / 12 / 16 / 24 / 32 / 48 / 64`.
- **Radii:** crisp technical tokens `2px` (badges/inputs), `4px` (buttons/cards), `6px` (panels/modals).
- **Elevation:** 3 flat border-first levels (base / raised / overlay). Zero blur/glow shadows.
- **Icons:** Lucide React only, consistent `1.75` stroke, zero emoji as icons.
- **Density:** `compact` (default for tables/boards) vs `comfortable`, persisted per user.
- **Motion:** `120–180ms cubic-bezier(0.2, 0, 0, 1)`, `transform`/`opacity` only; disabled under `prefers-reduced-motion`.
- **Voice:** sentence case, active, specific, no hype; errors explain what happened and next step.
- **Enterprise theming:** per-workspace name, logo mark, and accent hue (`10–350°`) validated against WCAG 2.2 AA contrast (`≥4.5:1`) before applying.
