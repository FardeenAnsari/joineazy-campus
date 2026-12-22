<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="frontend/public/logo.png" />
    <source media="(prefers-color-scheme: light)" srcset="frontend/public/logo-light.png" />
    <img src="frontend/public/logo.png" alt="Joineazy Campus" width="320" />
  </picture>
</p>

# Joineazy Campus

Full-stack student, group, and assignment management system built for **Joineazy Technical Task 1 (Full Stack Intern)**. Students form project groups, invite peers by email or student ID, open faculty OneDrive folders, and confirm submissions through a server-enforced two-step check. Professors publish assignments to all students or selected groups, monitor group-wise and student-wise confirmations, and inspect completion analytics.

---

## Features

### Student role
- Register and sign in with JWT authentication (`student` role enforced on signup).
- Create project groups and receive a unique group reference code (`GRP-XXXX`).
- Search and invite teammates by **email** or **student ID** (pending invite with Accept/Decline, plus an instant-add toggle for quick demos).
- View assignments targeted to all students or to active groups they belong to.
- Open faculty **OneDrive submission links** directly from each card or verification dialog.
- Complete **two-step submission verification** (`Yes, I have submitted` -> final confirmation checkbox + optional note).
- Track team completion using animated progress bars, completion badges, and member breakdowns.

### Admin (Professor) role
- Create, edit, and delete assignments (title, description, due date, validated OneDrive URL).
- Target assignments to **all students** or **specific groups** through a normalized join table.
- Inspect analytics summarizing overall completion rate, confirmed count, awaiting Step 2 count, assignment stacked bars (Recharts), and per-group performance.
- Click any assignment card on `/admin/assignments` to open a popup showing full assignment details and live submission status grouped by team or listed individually (with `Confirmed`, `Step 1`, and `Pending` filters).
- Filter the **group-wise and student-wise submission matrix** by assignment, group, status, or search text, and export the filtered view as CSV (formula-neutralized).

---

## Demo Accounts

Seeded automatically by `npm run db:seed` (and `SEED_ON_START=true` in Docker Compose). Quick-fill buttons appear on `/login`.

| Role | Name | Email | Password | Student ID | Notes |
| --- | --- | --- | --- | --- | --- |
| Professor (Admin) | Dr. Vikram Mehta | `prof.mehta@joineazy.edu` | `CampusAdmin!26` | N/A | Full analytics & assignment CRUD |
| Student | Aarav Sharma | `aarav.sharma@joineazy.edu` | `StudentPass!26` | `CS2026-001` | Meridian Studio leader |
| Student | Priya Nair | `priya.nair@joineazy.edu` | `StudentPass!26` | `CS2026-002` | Meridian Studio member |
| Student | Rohan Verma | `rohan.verma@joineazy.edu` | `StudentPass!26` | `CS2026-003` | Pending invite to Meridian Studio |
| Student | Meera Kulkarni | `meera.kulkarni@joineazy.edu` | `StudentPass!26` | `CS2026-004` | Vertex Lab leader |
| Student | Kabir Das | `kabir.das@joineazy.edu` | `StudentPass!26` | `CS2026-005` | Vertex Lab member |
| Student | Ananya Iyer | `ananya.iyer@joineazy.edu` | `StudentPass!26` | `CS2026-006` | Ungrouped (ready to invite) |

---

## Repository Layout

```text
Campus/
├── docker-compose.yml              # PostgreSQL 16, Express API, and Nginx React SPA
├── .env.example                    # Root environment variable template
├── scripts/record-demo.mjs         # Playwright demo video/GIF recorder
├── backend/
│   ├── Dockerfile
│   └── src/
│       ├── config/                 # Zod env validation & shared pg Pool
│       ├── db/migrations/          # Versioned SQL schema
│       ├── db/migrate.ts           # Idempotent migration runner
│       ├── db/seed.ts              # Idempotent demo seed script
│       ├── middleware/             # JWT auth, role guard, Zod validator, error handler
│       ├── modules/                # auth, students, groups, assignments, submissions, analytics
│       ├── tests/api.test.ts       # Vitest + Supertest integration tests
│       └── utils/                  # HttpError, asyncHandler, code & URL helpers
└── frontend/
    ├── Dockerfile
    ├── nginx.conf
    ├── vercel.json                 # SPA rewrite for Vercel
    ├── components.json             # shadcn / Animate UI / Watermelon UI registry config
    └── src/
        ├── styles/                 # Design tokens (OKLCH/hex), base CSS, Tailwind v4 theme
        ├── components/
        │   ├── animate-ui/         # Installed Animate UI TopographyBackground
        │   ├── backgrounds/        # Layered SVG cartography, grid, dot matrix patterns
        │   ├── layout/             # Hybrid dark spruce sidebar + warm off-white workspace
        │   ├── motion/             # Shared easing curve preset
        │   └── ui/                 # Button, Badge, Input, Dialog, ProgressBar, Avatar, States
        ├── features/               # auth, student, groups, admin pages
        ├── lib/                    # Typed fetch client, formatters, cn helper
        └── store/                  # Zustand persisted JWT session store
```

---

## Architecture Overview

```mermaid
flowchart LR
  subgraph Client["React SPA (Vite + Tailwind v4)"]
    UI["Student & Admin Views"]
    Store["Zustand JWT Store"]
    API["Typed Fetch Client"]
    UI --> Store
    UI --> API
  end

  subgraph Server["Node.js + Express API (TypeScript)"]
    AuthMW["JWT Auth + RBAC"]
    Routes["Domain Modules\n(auth, groups, assignments,\nsubmissions, analytics)"]
    Val["Zod Validation &\nError Handler"]
    API -- "HTTPS / Bearer JWT" --> AuthMW --> Val --> Routes
  end

  subgraph Data["PostgreSQL"]
    PG[("Normalized Relational\nTables + Indexes")]
    Routes -- "Parameterized pg SQL" --> PG
  end

  UI -. "External Upload" .-> OD["Microsoft OneDrive\nSubmission Folders"]
```

---

## Database Schema (ER Diagram)

```mermaid
erDiagram
  USERS ||--o{ GROUPS : creates
  USERS ||--o{ GROUP_MEMBERS : joins
  GROUPS ||--o{ GROUP_MEMBERS : contains
  USERS ||--o{ ASSIGNMENTS : publishes
  ASSIGNMENTS ||--o{ ASSIGNMENT_TARGET_GROUPS : targets
  GROUPS ||--o{ ASSIGNMENT_TARGET_GROUPS : receives
  ASSIGNMENTS ||--o{ SUBMISSIONS : tracks
  USERS ||--o{ SUBMISSIONS : submits
  GROUPS ||--o{ SUBMISSIONS : snapshots

  USERS {
    uuid id PK
    varchar student_id UK "Required for students"
    varchar full_name
    varchar email UK
    text password_hash
    varchar role "student | admin"
    varchar avatar_color
    timestamptz created_at
  }

  GROUPS {
    uuid id PK
    varchar name
    varchar code UK "e.g. GRP-MRD1"
    varchar description
    uuid created_by FK
    timestamptz created_at
  }

  GROUP_MEMBERS {
    uuid id PK
    uuid group_id FK
    uuid user_id FK
    varchar member_role "leader | member"
    varchar status "invited | active"
    uuid invited_by FK
    timestamptz joined_at
  }

  ASSIGNMENTS {
    uuid id PK
    varchar title
    text description
    timestamptz due_date
    text onedrive_url
    varchar target_scope "all | groups"
    uuid created_by FK
    timestamptz created_at
    timestamptz updated_at
  }

  ASSIGNMENT_TARGET_GROUPS {
    uuid assignment_id PK_FK
    uuid group_id PK_FK
  }

  SUBMISSIONS {
    uuid id PK
    uuid assignment_id FK
    uuid student_id FK
    uuid group_id FK "Nullable snapshot"
    varchar status "step_one_verified | confirmed"
    timestamptz step_one_at
    timestamptz confirmed_at
    varchar note
  }
```

---

## Setup & Run Instructions

### Option 1: Docker Compose (recommended)
```bash
cp .env.example .env
# Edit .env with your preferred database password and JWT_SECRET.
docker compose up --build
```
- Frontend: `http://localhost:8080`
- Backend API: `http://localhost:4100/api/health`
- PostgreSQL 16 (host port `5433` to avoid colliding with a local Postgres on `5432`)

The backend container runs `migrate.js`, executes the idempotent `seed.js` script when `SEED_ON_START=true`, and starts the Express server.

### Option 2: Local development
**Prerequisites:** Node.js `>= 20`, `npm`, PostgreSQL running locally.

1. Create databases:
   ```bash
   createdb joineazy_campus
   createdb joineazy_campus_test
   ```
2. Configure and start the backend:
   ```bash
   cd backend
   cp ../.env.example .env
   # Set DATABASE_URL=postgresql://<user>@localhost:5432/joineazy_campus and JWT_SECRET (>=16 chars; 32+ recommended)
   npm install
   npm run db:migrate
   npm run db:seed
   npm run dev
   ```
   API listens on `http://localhost:4100`.
3. Configure and start the frontend:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
   App listens on `http://localhost:5174` (Vite proxies `/api` to `http://localhost:4100`).

### Tests & production builds
```bash
# Backend integration tests (runs against joineazy_campus_test)
cd backend && npm run typecheck && npm run build && npm test

# Frontend typecheck and split production bundle
cd frontend && npm run typecheck && npm run build
```

---

## Recording Demo Media

A Playwright script records both flows against the running local app with seeded data, injects a visible pointer with click ripples, saves raw `.webm` files to `docs/media/raw/` (gitignored), and converts them with `ffmpeg` into `docs/media/` (also kept local/gitignored):

```bash
# Prerequisites: backend (:4100) and frontend (:5174) running, ffmpeg on PATH
npm install
npm run demo:record
```

Generated assets in `docs/media/`:
- `demo.mp4` (`1280x720`) — student login, two-step confirmation, updated progress, professor login, submissions tracking, and overview chart.
- `demo.gif` (`< 10 MB`) — optimized README preview of the desktop flow.
- `demo-mobile.mp4` (`390x844`) — mobile viewport walkthrough of the student two-step flow.

Override defaults via `DEMO_BASE_URL`, `DEMO_STUDENT_EMAIL`, `DEMO_STUDENT_PASS`, `DEMO_ADMIN_EMAIL`, `DEMO_ADMIN_PASS`, or `DEMO_USE_BUNDLED_CHROMIUM=1`. The script picks the first unconfirmed assignment automatically without deleting database rows.

---

## API Endpoints

All protected endpoints require `Authorization: Bearer <token>`.

| Method | Path | Role | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Verifies API and PostgreSQL connectivity |
| `POST` | `/api/auth/register` | Public | Register a new `student` account (ignores client-sent `role`) |
| `POST` | `/api/auth/login` | Public | Authenticate user and return signed JWT |
| `GET` | `/api/auth/me` | Auth | Fetch current authenticated user profile |
| `GET` | `/api/students/search?q=` | Auth | Search students by name, email, or student ID |
| `GET` | `/api/groups` | Auth | Student: own/invited groups with roster; Admin: all groups |
| `POST` | `/api/groups` | Student | Create group and assign creator as active `leader` |
| `POST` | `/api/groups/:id/members` | Auth | Invite or instant-add student (`{ identifier, mode }`) |
| `POST` | `/api/groups/:id/respond` | Student | Accept or decline a pending invite (`{ decision }`) |
| `DELETE` | `/api/groups/:id/members/:userId` | Auth | Remove member (leader/admin) or leave group (self) |
| `GET` | `/api/assignments` | Auth | Student: visible assignments + progress; Admin: all + stats |
| `POST` | `/api/assignments` | Admin | Create assignment targeting `'all'` or specific `groupIds` |
| `PUT` | `/api/assignments/:id` | Admin | Update assignment and replace target groups atomically |
| `DELETE` | `/api/assignments/:id` | Admin | Delete assignment and cascade dependent records |
| `POST` | `/api/submissions/:assignmentId/initiate` | Student | **Step 1:** Record `"Yes, I have submitted"` (`step_one_verified`) |
| `POST` | `/api/submissions/:assignmentId/confirm` | Student | **Step 2:** Final confirmation (`409` if Step 1 missing) |
| `GET` | `/api/submissions/my-progress` | Student | Primary group summary and per-member completion counts |
| `GET` | `/api/analytics/overview` | Admin | Summary totals, assignment breakdown, and group performance |
| `GET` | `/api/analytics/tracking` | Admin | Filtered student-wise tracking (`assignmentId`, `groupId`, `status`) |

---

## Key Design & Security Decisions

- **Server-enforced two-step verification:** Relying only on a UI modal leaves the workflow bypassable via curl or browser devtools. Splitting submission into `/initiate` and `/confirm` with a PostgreSQL `CHECK` constraint (`confirmed_at IS NOT NULL` only when `status = 'confirmed'`) enforces both steps atomically. Calling `/confirm` directly returns `409 STEP_ONE_REQUIRED`.
- **Privilege-escalation protection:** Public `POST /api/auth/register` hardcodes `role = 'student'` even if a caller injects `role: "admin"`. Admin accounts are provisioned through server-side seed/migration tooling.
- **Parameterized SQL over ORM magic:** Direct `pg` queries with explicit migrations make constraints, `LATERAL` joins, `FILTER (WHERE ...)` aggregates, and indexes easy to audit and explain in interviews.
- **Bundle splitting & motion discipline:** Faculty pages (which import `recharts`) are lazy-loaded so students skip charting JS. Animations run via GPU-composited `transform`/`opacity` (`scaleX` progress bars, Motion 15, Animate UI `TopographyBackground`) and respect `prefers-reduced-motion`.
- **Hybrid Dark + Light design system:** Deep Spruce Obsidian (`#0C1110`) sidebar and selective `#12201B` analytics panels establish hierarchy against a warm off-white `#F3F5F2` workspace, white cards, and Signal Amber (`#E58A3C`) active indicators.

---

## Deployment Guide

### Frontend on Vercel
1. Import the GitHub repository in Vercel and set **Root Directory** to `frontend`.
2. Framework preset: **Vite** (`npm run build`, output `dist`). `frontend/vercel.json` handles SPA route rewrites.
3. Add environment variable: `VITE_API_URL=https://<your-backend-host>/api`.

### Backend + PostgreSQL on Render / Railway / Neon
1. Create a managed PostgreSQL database (Neon, Supabase, or Railway Postgres) and copy the connection string.
2. Deploy `backend/` as a Node web service (build: `npm ci && npm run build`, start: `node dist/db/migrate.js && node dist/server.js`; run `node dist/db/seed.js` once for demo data).
3. Configure env vars: `NODE_ENV=production`, `DATABASE_URL`, `JWT_SECRET` (32+ random bytes), and `CORS_ORIGIN=https://<your-vercel-domain>`.
