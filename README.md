<p align="center">
  <h1 align="center">🏗️ Thittam — Project Management System</h1>
  <p align="center">
    A full-featured, enterprise-grade project management platform built for teams that need structured workflows, role-based access control, and real-time collaboration.
  </p>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Next.js-14-black?logo=next.js" alt="Next.js 14" />
  <img src="https://img.shields.io/badge/TypeScript-5.6-blue?logo=typescript" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Prisma-5.21-2D3748?logo=prisma" alt="Prisma" />
  <img src="https://img.shields.io/badge/Socket.IO-4.8-010101?logo=socket.io" alt="Socket.IO" />
  <img src="https://img.shields.io/badge/TailwindCSS-3.4-06B6D4?logo=tailwindcss" alt="TailwindCSS" />
  <img src="https://img.shields.io/badge/SQLite-Local-003B57?logo=sqlite" alt="SQLite" />
</p>

---

## 📸 Screenshots

<p align="center">
  <img src="docs/screenshots/dashboard.png" alt="Dashboard" width="100%" />
  <br/><em>Dashboard — At-a-glance overview of projects, tasks, and team activity</em>
</p>

<p align="center">
  <img src="docs/screenshots/projects.png" alt="Projects List" width="100%" />
  <br/><em>Projects — List, Kanban, Calendar, Gantt, and Pipeline views</em>
</p>

<p align="center">
  <img src="docs/screenshots/project-detail.png" alt="Project Detail" width="100%" />
  <br/><em>Project Detail — Tasks, milestones, comments, attachments, and approval workflows</em>
</p>

---

## ✨ Features

### Project Management
- **Multi-view projects** — List, Kanban board, Calendar, Gantt chart, and Workflow Pipeline views
- **Task management** — Create, assign, prioritize, and track tasks with subtasks and checklists
- **Milestones** — Define and track project milestones with progress indicators
- **Task dependencies** — Set up task dependencies to manage workflow order
- **Labels & tags** — Organize projects and tasks with customizable color-coded labels
- **File attachments** — Upload and manage documents attached to projects or tasks
- **Threaded comments** — Collaborate through comments on projects with threaded discussions
- **Project history** — Full audit trail of all changes made to a project

### Approval Workflows
- **Multi-stage approvals** — Projects flow through Team Lead → HOD → Admin approval stages
- **Approval queue** — Dedicated page for reviewing and approving/rejecting pending projects
- **Approval delegation** — Delegate approval authority to other users when unavailable

### Team & Organization
- **9 user roles** — Admin, HR, HOD, Team Lead, Employee, Intern, Contractor, Client, Viewer
- **Department management** — Create departments, assign HODs, and manage teams
- **Team structure** — Organize users into teams within departments
- **Department transfers** — Request and approve user transfers between departments
- **Workload view** — Visualize team member capacity and task distribution

---

## 🔐 Registration & Self-Hosting

Thittam PM includes a secure, configurable registration flow tailored for self-hosted and bring-your-own-backend (BYOB) deployments:

### Registration Modes (default: `invite-only`)
Set via `REGISTRATION_MODE` in `.env` or live inside **Admin → Registration** (`/admin/registration`):
- **`invite-only`** — Requires a valid single-use 256-bit CSPRNG invite token (stored only as SHA-256 hash, 24h expiry, consumed atomically).
- **`allowlist`** — Restricts signup to `ALLOWED_EMAIL_DOMAINS` or `ALLOWED_EMAIL_ADDRESSES` (strict normalization, homoglyph rejection, `+alias` policy).
- **`open`** — Public signup with optional manual approval queue (`REGISTRATION_REQUIRE_APPROVAL=true`).

### First-Run Owner Setup & Local-Only Mode
- **Owner Setup Wizard (`/setup`):** When zero users exist, `/signup` routes to `/setup` to atomically create the root `ADMIN` account. Once any user exists, `POST /api/auth/setup` permanently returns `403`.
- **Local-Only Vault (`/signup?mode=local`):** Creates an offline browser profile encrypted with WebCrypto **AES-256-GCM + PBKDF2-SHA256 (310k iterations)** with zero network calls.

### Key Environment Variables
| Variable | Default | Purpose |
| --- | --- | --- |
| `REGISTRATION_MODE` | `invite-only` | `invite-only`, `allowlist`, or `open` |
| `ALLOWED_EMAIL_DOMAINS` | *(empty)* | Comma-separated allowlisted domains |
| `ALLOWED_EMAIL_ADDRESSES` | *(empty)* | Comma-separated exact allowlisted emails |
| `REGISTRATION_REQUIRE_APPROVAL` | `false` | Require admin approval in `open` mode |
| `ALLOW_PLUS_ALIAS` | `true` | Allow or reject `user+tag@domain.com` |
| `ENABLE_HIBP_CHECK` | `false` | Optional HIBP k-anonymity breached-password check |
| `CAPTCHA_PROVIDER` / `CAPTCHA_SITE_KEY` / `CAPTCHA_SECRET_KEY` | *(empty)* | Optional `turnstile` or `hcaptcha` |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` / `SMTP_FROM` | *(empty)* | Email delivery (logs link in dev only if unset) |
| `AUTH_BACKEND_ADAPTER` | `prisma` | `prisma`, `supabase`, `firebase`, `custom-rest`, `custom-graphql` |

### Connecting Your Own Backend
Implement the contract in [`docs/openapi-registration.yaml`](docs/openapi-registration.yaml) or run the zero-dependency reference server:
```bash
node docs/reference-backend-server.js
AUTH_BACKEND_ADAPTER=custom-rest CUSTOM_AUTH_API_URL=http://127.0.0.1:4100 npm run dev
```

### Security Guarantees
- Passwords hashed with bcrypt cost 12, minimum 12 chars (no composition theater), strength meter.
- Anti-enumeration responses and timing floors on `/api/auth/register` and `/api/auth/resend-verification`.
- Mass-assignment protection (new self-registered accounts always receive the lowest role `VIEWER`).
- Append-only SHA-256 hash-chained `AuthAuditLog` verified inside **Admin → Registration**.

---

## 🌐 Compatibility & Self-Hosting Devices

- **Viewports:** 320px reflow floor, phones (360–440px, portrait & landscape), foldables (cover & unfolded `horizontal-viewport-segments: 2`), tablets & split-screen (600–1024px), laptops/desktops (1280–1920px), ultrawide/TV (2560–3840px capped cleanly).
- **Browsers:** Chrome, Edge, Firefox, Safari 15+ (macOS/iOS/iPadOS), Samsung Internet, Opera, Android WebView (targets set via `browserslist` in `package.json`). Smartwatches and feature phones are out of scope.
- **Accessibility & Input:** Pointer/Touch/Keyboard sensors on Kanban with non-drag **"Move to…"** menu, `16px` mobile inputs (prevents iOS zoom), `≥44px` coarse-pointer tap targets, `prefers-reduced-motion`, `prefers-contrast`, `forced-colors`, print styles, `<noscript>` fallback, and IME composition guards.
- **Offline & Real-Time:** App-shell PWA (`manifest.json`, `sw.js` — never caches `/api/`), offline banner, safe storage/clipboard fallbacks, and Socket.IO WebSocket → HTTP long-polling fallback with `visibilitychange`/`online` resume.

### Low-Resource & Multi-Arch Hosting
- **Minimum:** 512 MB RAM / 1 vCPU (SQLite + local disk); recommended 2 GB RAM / 2 vCPU for PostgreSQL + Redis.
- **Multi-arch Docker (`linux/amd64` + `linux/arm64`):** Works on Windows, macOS (incl. Apple Silicon), Linux, Raspberry Pi, and cloud VPS via `.github/workflows/docker-multiarch.yml`:
  ```bash
  docker buildx build --platform linux/amd64,linux/arm64 -t thittam-pm:latest .
  ```
- **LAN / HTTP Access:** Set `ALLOWED_ORIGINS=http://<LAN_IP>:3000` in `.env`. Note: on non-HTTPS LAN origins, browsers restrict Service Workers, WebAuthn/passkeys, and `navigator.clipboard` (Thittam automatically degrades clipboard copy and skips SW registration). Use HTTPS via Caddy/Nginx/Cloudflare Tunnel for full PWA features.
- **Testing:** Run `npx tsx scripts/test_compat_suite.ts` (unit checks) and `node scripts/playwright_compat_matrix.mjs` (viewport matrix when Playwright browsers are installed).

---

## 🎨 Design System

- **Direction:** *Calm, dense, trustworthy data tool* — flat border-first surfaces, zero glassmorphism/glow, crisp `2px/4px/6px` radii, and tabular numerals.
- **3-Tier Tokens:** Primitive → Semantic → Component OKLCH variables in [`src/styles/tokens.css`](src/styles/tokens.css) and [`tokens.dtcg.json`](tokens.dtcg.json), anchored on **mineral teal (`185°`)**.
- **Themes & Density:** Separately crafted `dark` (default), `light`, and `high-contrast` themes plus `compact` (default) / `comfortable` density toggles persisted safely per user.
- **Self-Hosted Typography:** Zero external font CDNs; metric-matched grotesque/humanist + mono stacks.
- **Automated Token Audit:** Run `npm run audit:tokens` (`scripts/audit_design_tokens.mjs`).

## 🏢 Enterprise Readiness

| Surface | Path | Controls / Evidence |
| --- | --- | --- |
| Trust Center | `/trust` | SOC 2 / ISO 27001 controls map (with plain certification disclaimer), RPO/RTO, AI policy, subprocessors |
| Accessibility & VPAT | `/accessibility` | WCAG 2.2 AA conformance summary and VPAT-ready template |
| Governance Console | `/admin/enterprise` | SSO (SAML/OIDC), SCIM, MFA policy, IP allowlist, SIEM webhook, retention, legal hold, integration revoke, brand hue contrast guard, Jira/Asana/Trello/CSV dry-run importer |
| Audit Export | `/api/admin/audit-export` | Formula-safe CSV & JSON exports of `AuthAuditLog` + `ActivityLog` |
| Registration Console | `/admin/registration` | Invite-only / allowlist / open modes, 24h single-use invites, approval queue, hash-chain integrity check |

---

## 🔒 Local Sign-Up & Connecting Your Backend

- **Fully Local Today (`/local`):** Create one or more device-local profiles encrypted with **AES-256-GCM** and **PBKDF2-SHA256 (600,000 iterations)**, random per-profile salts, unique IV per record, client-generated **UUIDv7** IDs, exponential wrong-passphrase backoff, optional wipe-after-N-failures (off by default), auto-lock on idle/tab close (key material zeroed from memory), and encrypted archive export/import.
- **Recovery Key Warning:** Each profile displays a one-time recovery key once. **Losing both your passphrase and recovery key means your encrypted local data cannot be recovered.**
- **Connect Your Backend & Migrate:** Enter your self-hosted backend URL (checked against SSRF & HTTPS policy), sign in on the server, run a **Dry-Run Preview**, and migrate in resumable, SHA-256-verified, idempotent chunks via `POST /api/migration`. Your encrypted local copy stays intact for rollback, and **local owner roles never grant server admin privileges**.
- **Public Policy Endpoint:** `GET /api/auth/config` (alias of `/api/auth/registration-config`) exposes the active mode (`invite-only` / `allowlist` / `open`), first-run `needsSetup` lock, and non-secret policy flags. See [`docs/openapi-registration.yaml`](docs/openapi-registration.yaml).

### People Support System
- **Support requests** — Employees can raise support requests (HR, Admin, or department-specific)
- **Escalation pipeline** — Requests route through Team Lead → HOD → Admin based on type
- **Request tracking** — Track status from submission through resolution

### Security & Access Control
- **Role-based permissions** — Granular access control based on user roles
- **CSRF protection** — Cross-site request forgery protection on all mutations
- **Session management** — Secure cookie-based sessions with heartbeat keepalive
- **Rate limiting** — Protection against brute-force login attempts
- **Account lockout** — Automatic lockout after failed login attempts
- **Activity logging** — Full audit trail of user actions

### Real-Time Collaboration
- **WebSocket integration** — Real-time updates via Socket.IO
- **Live presence** — See who else is viewing the same project
- **Instant notifications** — Real-time notification delivery

### Additional Features
- **Global search** — Search across projects and tasks instantly (Ctrl/⌘ + K)
- **Dark mode UI** — Beautiful dark-themed interface throughout
- **Notification preferences** — Customize which notifications you receive
- **Timeline tracking** — Log hours spent on tasks with daily timeline entries
- **Export capabilities** — Export project data for reporting

---

## 🏗️ Tech Stack

| Layer | Technology |
|-------|-----------|
| **Framework** | [Next.js 14](https://nextjs.org/) (App Router) |
| **Language** | [TypeScript 5.6](https://www.typescriptlang.org/) |
| **Database** | [SQLite](https://sqlite.org/) (dev) / [PostgreSQL 16](https://www.postgresql.org/) (production) |
| **ORM** | [Prisma 5.21](https://www.prisma.io/) |
| **Real-time** | [Socket.IO 4.8](https://socket.io/) |
| **Styling** | [Tailwind CSS 3.4](https://tailwindcss.com/) |
| **UI Components** | Custom components + [Lucide Icons](https://lucide.dev/) |
| **Charts** | [Recharts 2.13](https://recharts.org/) |
| **Drag & Drop** | [@dnd-kit](https://dndkit.com/) |
| **Auth** | Custom session-based (bcrypt + secure cookies) |
| **Server** | Custom Node.js server (Next.js + Socket.IO) |

---

## 📁 Project Structure

```
thittam-pm/
├── prisma/
│   ├── schema.prisma          # Database schema (23 models)
│   └── seed.ts                # Demo data seeder
├── server.js                  # Custom Node server (Next.js + WebSocket)
├── src/
│   ├── app/
│   │   ├── (auth)/            # Login & password reset pages
│   │   ├── (dashboard)/       # All authenticated pages
│   │   │   ├── dashboard/     # Main dashboard
│   │   │   ├── projects/      # Projects list & detail
│   │   │   ├── departments/   # Department management
│   │   │   ├── users/         # User management
│   │   │   ├── workload/      # Team workload view
│   │   │   ├── support-requests/
│   │   │   ├── notifications/
│   │   │   ├── activity-log/
│   │   │   ├── approval-queue/
│   │   │   └── profile/
│   │   └── api/               # REST API routes
│   │       ├── auth/          # Login, logout, session
│   │       ├── projects/      # CRUD + approve/reject
│   │       ├── tasks/         # CRUD + subtasks, comments, dependencies
│   │       ├── users/         # User management
│   │       ├── departments/   # Departments + transfers
│   │       ├── notifications/ # Notifications + preferences
│   │       ├── support-requests/
│   │       ├── workload/
│   │       ├── timeline/
│   │       ├── delegations/
│   │       ├── attachments/
│   │       ├── labels/
│   │       ├── search/
│   │       └── activity-log/
│   ├── components/
│   │   ├── projects/          # Project views (List, Kanban, Gantt, Calendar, Pipeline)
│   │   ├── tasks/             # Task detail drawer
│   │   ├── comments/          # Comment threads
│   │   ├── support/           # Support request stepper
│   │   ├── layout/            # Header, Sidebar, Search modal
│   │   ├── providers/         # Socket.IO provider
│   │   └── ui/                # Reusable UI components
│   ├── lib/
│   │   ├── auth.ts            # Session management
│   │   ├── db.ts              # Prisma client singleton
│   │   ├── permissions.ts     # Role-based access control
│   │   ├── security.ts        # CSRF & input sanitization
│   │   ├── rateLimit.ts       # Rate limiting
│   │   ├── types.ts           # TypeScript type definitions
│   │   └── socket-server.ts   # Socket.IO server types
│   └── middleware.ts          # Auth middleware (route protection)
├── docker-compose.yml         # Docker setup (PostgreSQL)
├── tailwind.config.js
├── tsconfig.json
└── package.json
```

---

## 🚀 Getting Started

### Prerequisites

- **Node.js** 18+ 
- **npm** 9+

### Installation

```bash
# 1. Clone the repository
git clone https://github.com/shreenihil/thittam-pm.git
cd thittam-pm

# 2. Install dependencies
npm install

# 3. Set up environment variables
cp .env.example .env
# Or create .env manually with:
#   DATABASE_URL="file:./dev.db"
#   UPLOAD_DIR="./uploads"
#   PORT=3000

# 4. Initialize the database
npx prisma db push

# 5. Seed demo data
npm run db:seed

# 6. Start the development server
npm run dev
```

The app will be available at **http://localhost:3000**

### Demo Accounts

All demo accounts use the password: **`thittam123`**

| Role | Email | Access Level |
|------|-------|-------------|
| **Admin** | `admin@thittam.local` | Full system access |
| **HR** | `hr@thittam.local` | HR operations, user management |
| **HOD** | `hod@thittam.local` | Department head, approvals |
| **Team Lead** | `teamlead@thittam.local` | Team management, task assignment |
| **Employee** | `employee@thittam.local` | Project & task work |
| **Intern** | `intern@thittam.local` | Limited project access |
| **Contractor** | `contractor@thittam.local` | Assigned projects only |
| **Client** | `client@thittam.local` | View assigned projects |
| **Viewer** | `viewer@thittam.local` | Read-only access |

---

## 🐳 Docker Deployment (Production)

For production deployment with PostgreSQL:

```bash
docker-compose up -d
```

This starts:
- **App server** on port `3000`
- **PostgreSQL 16** on port `5432`

---

## 📊 Database Schema

The application uses **23 models** to manage the full project lifecycle:

```
Department ──┬── Team ──── User
             │              ├── Session
             │              ├── Project ──┬── Task ──┬── Subtask
             │              │             │          ├── Comment
             │              │             │          ├── TaskDependency
             │              │             │          └── TaskLabel
             │              │             ├── Milestone
             │              │             ├── Attachment
             │              │             ├── ProjectMember
             │              │             ├── ProjectLabel
             │              │             └── TimelineEntry
             │              ├── SupportRequest
             │              ├── Notification
             │              ├── NotificationPreference
             │              ├── ApprovalDelegation
             │              └── ActivityLog
             ├── DepartmentRequest
             └── DepartmentHistory
```

---

## 🔌 API Reference

### Authentication
| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/auth/login` | Login with email & password |
| `POST` | `/api/auth/logout` | End session |
| `GET` | `/api/auth/me` | Get current user |
| `POST` | `/api/auth/heartbeat` | Session keepalive |
| `POST` | `/api/auth/reset-password` | Reset password |

### Projects
| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/projects` | List all projects |
| `POST` | `/api/projects` | Create project |
| `GET` | `/api/projects/:id` | Get project details |
| `PATCH` | `/api/projects/:id` | Update project |
| `DELETE` | `/api/projects/:id` | Delete project |
| `POST` | `/api/projects/:id/approve` | Approve project |
| `POST` | `/api/projects/:id/reject` | Reject project |
| `GET` | `/api/projects/:id/milestones` | Get milestones |
| `GET` | `/api/projects/:id/history` | Get change history |

### Tasks
| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/tasks` | List all tasks |
| `POST` | `/api/tasks` | Create task |
| `GET` | `/api/tasks/:id` | Get task details |
| `PATCH` | `/api/tasks/:id` | Update task |
| `DELETE` | `/api/tasks/:id` | Delete task |
| `POST` | `/api/tasks/:id/subtasks` | Add subtask |
| `PATCH` | `/api/tasks/:id/subtasks` | Toggle subtask |
| `POST` | `/api/tasks/:id/comments` | Add comment |
| `GET` | `/api/tasks/:id/dependencies` | Get dependencies |

### Other Endpoints
| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET/POST` | `/api/users` | User management |
| `GET/POST/PATCH` | `/api/departments` | Department management |
| `GET/POST` | `/api/labels` | Label management |
| `GET` | `/api/notifications` | Get notifications |
| `GET` | `/api/workload` | Team workload data |
| `GET` | `/api/search?q=` | Global search |
| `GET/POST` | `/api/support-requests` | Support requests |
| `GET/POST` | `/api/timeline` | Timeline entries |
| `GET/POST` | `/api/delegations` | Approval delegations |
| `POST` | `/api/attachments` | File upload |
| `GET` | `/api/activity-log` | Audit logs |

---

## 🛡️ Security Features

- **Session-based authentication** with secure, HTTP-only cookies
- **CSRF tokens** validated on all state-changing requests
- **Rate limiting** on login endpoint (5 attempts / 15 min window)
- **Account lockout** after repeated failed login attempts
- **Input sanitization** to prevent XSS attacks
- **Role-based access control** enforced on every API route
- **Project-level permissions** — users only see projects they have access to

---

## 📝 Available Scripts

| Script | Description |
|--------|-------------|
| `npm run dev` | Start development server (with WebSocket) |
| `npm run build` | Build for production |
| `npm start` | Start production server |
| `npm run lint` | Run ESLint |
| `npm run db:push` | Push schema changes to database |
| `npm run db:seed` | Seed database with demo data |

---

## 🤝 Contributing

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

---

## 📄 License

This project is private and proprietary. All rights reserved.

---

<p align="center">
  Built with ❤️ using Next.js, TypeScript, and Prisma
</p>

---

## Recovery Token (Your Account's Spare Key)

Every account gets a **Recovery Token** — a long, easy-to-group code with built-in typo checking (check characters).
- **Save it once** during setup or in **My Profile → Recovery Token**. Use Copy, Download `.txt`, or Print.
- **How it stays private**: your browser splits the token with HKDF into two separate keys — a **server verifier** (stored only as a salted SHA-256 hash) and a **vault wrap key** (never sent to any server).
- **Forgot password?**: open `/forgot-password`, enter your email + Recovery Token, and choose a new password. Your old token stops working immediately, every signed-in device is logged out, and you receive a fresh Recovery Token to save.
- **Policy option**: admins can choose `RECOVERY_POLICY=token-only` (default; works even if email is down) or `token-and-email` (stricter; requires both your token and an email confirmation link).
- **Lost your token too?**: in server mode, an admin can send a one-time reset email (admins can never see or set your password).

## Passphrase (Local Vault)

When using **Local Mode** (`/local`), your **vault passphrase** locks your data directly on your device.
- It **never leaves your device**, so nobody can reset it for you.
- Pick 4–5 everyday words (at least 12 characters) — use the built-in **Generate suggestion** button or type your own sentence.
- You'll get a short **3-step explainer** and a **practice unlock** before your vault is locked.
- If you forget your passphrase, your **Recovery Token** unlocks and re-locks your data key without losing a single record.

## Host It Yourself in 10 Minutes

Quick glossary: **Server** = a computer that stays on · **Backend** = where your team's data is saved.

1. **Try it on your own computer**
   - Mac/Linux: `chmod +x start.sh && ./start.sh`
   - Windows: `start.bat`
2. **Run it for your team on a cloud server (with free automatic HTTPS)**
   - Run `chmod +x scripts/install_cloud.sh && ./scripts/install_cloud.sh`
   - It installs Docker, generates unique database passwords, configures Caddy for HTTPS, and only asks for your domain name and admin email.
3. **Check everything anytime**
   - Open `/setup-guide` in the app for the **Test Connection** traffic-light wizard and downloadable 1-page IT handover checklist.
   - Run `./scripts/doctor.sh` (or `npm run doctor`) for plain-English health checks and fixes.
4. **Back up & update**
   - Back up: `docker compose exec postgres pg_dump -U thittam thittam_pm > backup.sql`
   - Restore: `cat backup.sql | docker compose exec -T postgres psql -U thittam thittam_pm` (test this once a month!)
   - Update: `git pull && docker compose up -d --build`

---

## Host It (Per Provider)

All provider facts, limits, and doc links live in `providers.json` (single source of truth).
- **Hostinger / GoDaddy Managed Node.js & cPanel Node**: run `npm run package:managed && npm run verify:managed`, upload `thittam-managed-node.zip`, set `HOST_PROFILE=managed`, `DATABASE_URL`, and `CRON_SECRET`, and add the cron URLs shown in `/setup-guide` (`/api/cron/jobs`, `/api/cron/reminders`, `/api/cron/cleanup`).
- **cPanel Shared Static Hosting**: run `npm run package:static`, upload `dist-static/` to `public_html`, edit `config.json` with your external backend URL, and verify with `/validator.html`.
- **Hostinger VPS / GoDaddy VPS / Cloud VPS**: run `./scripts/install_cloud.sh` (Docker Compose + PostgreSQL + Caddy auto-HTTPS; add `--profile scale` for PgBouncer + Redis + `ulimit nofile: 65536`).
- **Local PC**: run `./start.sh` (Mac/Linux) or `start.bat` (Windows).

## Choose a Backend

Compare capabilities and cost models in `/setup-guide` (reads `providers.json`):
- **Built-in API (Recommended)**: PostgreSQL (VPS/scale), MySQL/MariaDB (managed hosts), or SQLite (local/small teams).
- **Supabase**: migration & RLS pack in `docs/backends/supabase/001_rls_pack.sql`. *Free cloud projects pause after inactivity.*
- **Appwrite**: document adapter (`src/lib/backends/adapters.ts`).
- **PocketBase**: single-writer SQLite with WAL + `busy_timeout` + serialized write queue (`docs/backends/pocketbase/SETUP.md`).
- **Firebase (Auth + Firestore)**: rules in `docs/backends/firebase/firestore.rules`, indexes in `firestore.indexes.json`, denormalized mapping in `DATA_MODEL.md`, and live read/write cost estimator in `/setup-guide`.
- **Custom REST / GraphQL**: implements `docs/openapi-registration.yaml`.

## Calendar & Feeds

Open `/calendar` for unified tasks, milestones, meetings, org events, leave, holidays, and announcements (month/week/day/agenda/timeline views, DST-aware RFC 5545 `RRULE`/`EXDATE`/`RECURRENCE-ID`, RSVP with mandatory guard, deadline heatmap, overdue strip, and revocable SHA-256 ICS feeds via `/api/calendar/ics/[token]`). Optional Google/Outlook/CalDAV sync activates only when OAuth env keys are configured.

## Capacity & Limits

See `LOAD_REPORT.md` for measured local numbers and staging k6 scripts (`k6/load_1000vu.js`, `k6/spike_2x.js`, `k6/soak_30m.js`).
- Realtime ladder: **WebSocket → SSE → jittered cursor long-poll** (`/api/realtime/poll`).
- Run `npm run audit:themes`, `npm run scan:secrets`, `npm run verify:managed`, and `npm run test` before deploying.
