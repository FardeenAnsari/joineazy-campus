<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="frontend/public/logo.png" />
    <source media="(prefers-color-scheme: light)" srcset="frontend/public/logo-light.png" />
    <img src="frontend/public/logo.png" alt="Joineazy Campus" width="320" />
  </picture>
</p>

# Joineazy Campus

Full-stack student, course-scoped group, and assignment management system for **Joineazy Technical Task 2 (Full Stack Intern)**. Redesigned in the **Terrain Atlas** visual identity: **Fraunces** editorial display typography, **Instrument Sans** interface copy, **Geist Mono** technical metadata, Deep Spruce (`#0C1110` / `#12201B`) navigation and elevation panels, Warm Canvas (`#F3F5F2`) paper workspaces, and Signal Amber (`#E58A3C`) accents.

**Live application:** https://joineazy-campus.vercel.app

Regenerate README screenshots, GIF, and `/login` preview videos anytime with `node scripts/capture-media.mjs --record-demos` (screenshots write to `assets/screenshots/`, demo MP4s to `frontend/public/demo/`; local docs/audit reports under `docs/` stay gitignored).

---

## Screenshots & Walkthrough

<p align="center">
  <img src="assets/screenshots/round2-demo.gif" alt="Joineazy Campus Round 2 Terrain Atlas walkthrough" width="680" />
</p>

| Login (Terrain Atlas) | Student Dashboard |
| --- | --- |
| ![Login screen](assets/screenshots/login.png) | ![Student dashboard](assets/screenshots/student-dashboard.png) |

| Individual Assignment | Group Assignment (Waiting for Leader) |
| --- | --- |
| ![Individual assignment](assets/screenshots/assignment-individual.png) | ![Group waiting for leader](assets/screenshots/assignment-group-waiting.png) |

| Group Acknowledgement Relay | Course Detail & Elevation |
| --- | --- |
| ![Group acknowledgement relay](assets/screenshots/assignment-group-relay.png) | ![Student course detail](assets/screenshots/student-course.png) |

| Professor Dashboard | Tracking & Status Filters |
| --- | --- |
| ![Professor dashboard](assets/screenshots/professor-dashboard.png) | ![Professor tracking](assets/screenshots/professor-tracking.png) |

<p align="center">
  <img src="assets/screenshots/student-dashboard-mobile.png" alt="Student dashboard on 360px mobile viewport" width="280" />
</p>

---

## Demo Accounts

Quick-fill buttons appear on `/login` only when `VITE_SHOW_DEMO_LOGIN=true` (enabled on the public demo deployment, `false` by default in `frontend/.env.example`).

| Role | Name | Email | Password | Starting state |
| --- | --- | --- | --- | --- |
| Professor (`admin`) | Dr. Vikram Mehta | `prof.mehta@joineazy.edu` | `CampusAdmin!26` | Teaches CS401 & CS408 |
| Professor (`admin`) | Dr. Kavita Rao | `prof.rao@joineazy.edu` | `CampusAdmin!26` | Teaches CS412 & CS420 |
| Student | Aarav Sharma | `aarav.sharma@joineazy.edu` | `StudentPass!26` | Leader in CS401/CS408; non-leader member in CS412 (`CS2026-001`) |
| Student | Priya Nair | `priya.nair@joineazy.edu` | `StudentPass!26` | Member in CS401; leader in CS412 (`CS2026-002`) |
| Student | Rohan Verma | `rohan.verma@joineazy.edu` | `StudentPass!26` | Pending invite to Meridian Studio in CS401 (`CS2026-003`) |
| Student | Ananya Iyer | `ananya.iyer@joineazy.edu` | `StudentPass!26` | Ungrouped in CS401 (sees "form or join a group" prompt, `CS2026-006`) |
| Student | Sanya Gupta | `sanya.gupta@joineazy.edu` | `StudentPass!26` | Solo leader in CS420 (`GRP-SOL8`, `CS2026-204`) |

All 12 seeded students (`CS2026-001`–`006` and `CS2026-201`–`206`) share password `StudentPass!26`.

---

## UI/UX Design Choices & Reasoning

- **Typography (self-hosted variable WOFF2, `font-display: swap`):** `Fraunces` (`65.1 KB`, `opsz 9..144`, `wght 400..600`, `SOFT=50`, `WONK=0`, preloaded) for greetings and titles, `Instrument Sans` (`29.2 KB`) for UI and body, `Geist Mono` (`22.6 KB`, `tabular-nums`) for codes, IDs, and timestamps. Zero external Google Fonts DNS/TLS roundtrips.
- **Hybrid spruce-and-paper hierarchy:** The persistent `#0C1110` sidebar and selective `#12201B` elevation panels separate navigation and summary totals from dense white cards and hairline ledger tables on `#F3F5F2`. Long tables and descriptions sit on flat paper with zero background texture.
- **Terrain Atlas metaphors:** Courses map as deterministic elevation sheets (`TerrainTile`), groups appear as connected node constellations (`GroupConstellation`), assignments track a 3-stage journey (`Upload → Submitted → Acknowledged`), and completion reads as elevation.
- **Course-scoped groups (Version A):** Every group lives inside one course (`groups.course_id`). Students never guess which team applies to which class, and inviting teammates searches only classmates enrolled in that course.
- **No dead buttons for non-leaders:** On a group assignment that is already `submitted`, a non-leader member sees a clear `"Waiting for <leader name> to acknowledge"` panel instead of a disabled button. An ungrouped student on a group assignment sees `"Form or join a group"` linking straight to `#group` on the course page.
- **Icon + text status vocabulary:** `Acknowledged`, `Submitted`, `Pending`, `Overdue`, and `Late` appear identically for individual and group assignments using Lucide icons plus text labels, never color alone.
- **Server-driven routing (`redirectTo`):** `/api/auth/login` and `/api/auth/register` return `redirectTo` (`/student` or `/professor`). The client stores and obeys that value, redirects wrong-role URLs to it, and clears the session on any mid-flow `401` with a return path (`/login?next=...`) and one deduplicated Sonner toast.
- **Inline validation without noise:** Auth inputs validate on blur, then re-validate on change. Valid inputs draw a subtle emerald underline; errors trigger one 260ms horizontal nudge instead of a shake loop.

---

## Collections to Relational Tables

The task brief uses MongoDB-style wording ("collections"). This project stores data in **PostgreSQL**, mapped as relational tables with foreign keys, composite constraints, and partial unique indexes:

| Task wording ("collection") | PostgreSQL table(s) | Key invariants |
| --- | --- | --- |
| Students & Professors | `users` | `role IN ('student','admin')`, unique lowercase email & student ID |
| Courses | `courses` | `professor_id` FK -> `users(id)` |
| Course enrolments | `course_enrollments` | Composite PK `(course_id, student_id)` |
| Groups & leaders | `groups`, `group_members` | `groups.course_id NOT NULL`, `groups.leader_id`, `UNIQUE(id, course_id)`, composite FK `(group_id, course_id)`, partial unique index `(course_id, user_id) WHERE status='active'`, single-leader partial unique index, deferred leader trigger |
| Assignments | `assignments`, `assignment_target_groups` | `course_id NOT NULL`, `submission_type IN ('individual','group')` |
| Submissions & acknowledgements | `submissions` | Shared table with nullable `student_id`/`group_id`, XOR `CHECK`, two partial unique indexes, `status IN ('submitted','acknowledged')`, `acknowledged_*` required iff `status='acknowledged'`; `pending` and `overdue` derived at query time |

---

## Component Structure & Architecture

```mermaid
flowchart TB
  subgraph Client["frontend/src (React 19 + Vite + Tailwind v4)"]
    App["App.tsx (lazy routes, redirectTo guards, Toaster)"]
    Shell["components/layout/AppShell.tsx"]
    Store["store/authStore.ts (Zustand JWT + redirectTo)"]
    API["lib/api.ts (fetch + ETag poll + 401 handler)"]
    Auth["features/auth/AuthPage.tsx + lazy AuthTopographyCanvas"]
    Stu["features/student/ (Dashboard, Course, Assignment, Progress)"]
    Grp["features/groups/GroupsPage.tsx"]
    Prof["features/professor/ (Dashboard, Course + CRUD + Tracking)"]
    Adm["features/admin/ (Overview Recharts, Submissions)"]
    Sig["components/campus/ (TerrainTile, GroupAckRelay, InkStamp, DeadlineHorizon, StatusBadge)"]
    App --> Store
    App --> Shell
    App --> Auth
    App --> Stu
    App --> Grp
    App --> Prof
    App --> Adm
    Stu --> Sig
    Prof --> Sig
    Auth --> API
    Stu --> API
    Prof --> API
  end

  subgraph Server["backend/src (Express + TypeScript + pg)"]
    MW["middleware/ (requireAuth, requireRole, validate, errorHandler)"]
    Courses["modules/courses/"]
    Assign["modules/assignments/ (incl. /status ETag, /submit, /acknowledge)"]
    Groups["modules/groups/ (course-scoped + ADR-003 transfer)"]
    SubSvc["modules/submissions/submissions.service.ts (FOR UPDATE txn)"]
    Analytics["modules/analytics/ (professor-scoped)"]
    DB[("PostgreSQL 16 / Neon")]
    API -- "HTTPS / Bearer JWT" --> MW --> Courses
    MW --> Assign --> SubSvc
    MW --> Groups
    MW --> Analytics
    Courses --> DB
    SubSvc --> DB
    Groups --> DB
    Analytics --> DB
  end
```

---

## Database Schema (ER Diagram)

```mermaid
erDiagram
  USERS ||--o{ COURSES : teaches
  USERS ||--o{ COURSE_ENROLLMENTS : enrolls
  COURSES ||--o{ COURSE_ENROLLMENTS : has
  COURSES ||--o{ GROUPS : scopes
  USERS ||--o{ GROUPS : leads
  GROUPS ||--o{ GROUP_MEMBERS : contains
  USERS ||--o{ GROUP_MEMBERS : joins
  COURSES ||--o{ ASSIGNMENTS : contains
  ASSIGNMENTS ||--o{ ASSIGNMENT_TARGET_GROUPS : targets
  GROUPS ||--o{ ASSIGNMENT_TARGET_GROUPS : receives
  ASSIGNMENTS ||--o{ SUBMISSIONS : tracks
  USERS ||--o{ SUBMISSIONS : "individual target"
  GROUPS ||--o{ SUBMISSIONS : "group target"

  COURSES {
    uuid id PK
    varchar code UK
    varchar title
    uuid professor_id FK
  }

  COURSE_ENROLLMENTS {
    uuid course_id PK_FK
    uuid student_id PK_FK
    timestamptz enrolled_at
  }

  GROUPS {
    uuid id PK
    uuid course_id FK "UNIQUE (id, course_id)"
    varchar name
    varchar code UK
    uuid leader_id FK
  }

  GROUP_MEMBERS {
    uuid id PK
    uuid group_id FK "Composite FK w/ course_id"
    uuid course_id FK
    uuid user_id FK
    varchar member_role "leader | member"
    varchar status "invited | active"
    timestamptz joined_at
  }

  ASSIGNMENTS {
    uuid id PK
    uuid course_id FK
    varchar title
    timestamptz due_date
    varchar submission_type "individual | group"
    varchar target_scope "all | groups"
  }

  SUBMISSIONS {
    uuid id PK
    uuid assignment_id FK
    uuid student_id FK "NULL for group"
    uuid group_id FK "NULL for individual"
    varchar status "submitted | acknowledged"
    uuid submitted_by FK
    timestamptz submitted_at
    uuid acknowledged_by FK
    timestamptz acknowledged_at
    varchar note
  }
```

---

## Key API Endpoints

| Method | Path | Role | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | API and PostgreSQL health check |
| `POST` | `/api/auth/register` | Public | Create student account, returns `{ token, user, redirectTo }` |
| `POST` | `/api/auth/login` | Public | Authenticate user, returns `{ token, user, redirectTo }` |
| `GET` | `/api/auth/me` | Auth | Current user and server `redirectTo` |
| `GET` | `/api/courses` | Auth | Student: enrolled courses + next due + progress; Prof: taught courses + breakdown |
| `POST` | `/api/courses` | Prof | Create course |
| `GET` | `/api/courses/:id` | Auth | Course detail (enrollment or ownership checked) |
| `DELETE` | `/api/courses/:id` | Prof | Delete owned course (cascades) |
| `POST` | `/api/courses/:id/enroll` | Prof | Enroll student by email or student ID |
| `GET` | `/api/courses/:id/students` | Auth | Enrolled classmate search for course group invites |
| `GET/POST` | `/api/courses/:id/assignments` | Auth / Prof | List or publish course assignments (`individual` or `group`) |
| `GET/POST` | `/api/courses/:id/groups` | Auth / Student | List or create course-scoped groups |
| `GET` | `/api/courses/:id/tracking` | Prof | Filter by `status` (`pending\|submitted\|acknowledged\|overdue`), `groupId`, `assignmentId` |
| `GET` | `/api/courses/:id/analytics` | Prof | Course summary, assignment stats, and group performance |
| `GET` | `/api/assignments/:id` | Auth | Full detail including `submissionType`, group roster, `canAcknowledge`, leader info |
| `GET` | `/api/assignments/:id/status` | Auth | Lightweight `ETag` / `If-None-Match` (`304`) polling endpoint |
| `POST` | `/api/assignments/:id/submit` | Student | Record `submitted` (server resolves individual vs group) |
| `POST` | `/api/assignments/:id/acknowledge` | Student | Record `acknowledged` (`403 NOT_GROUP_LEADER` for non-leaders, `409 SUBMIT_REQUIRED` if unsubmitted, `FOR UPDATE` idempotent) |
| `PUT/DELETE` | `/api/assignments/:id` | Prof | Edit (blocks type change with `409` if submissions exist) or delete inside own course |
| `GET/POST` | `/api/groups` | Auth / Student | List or create course-scoped groups |
| `POST` | `/api/groups/:id/members` | Auth | Invite or instant-add enrolled classmate (enforces 1 active group/course) |
| `POST` | `/api/groups/:id/respond` | Student | Accept or decline pending invite |
| `DELETE` | `/api/groups/:id/members/:userId` | Auth | Remove member or leave (auto-transfers leader; blocks solo leader with submissions) |
| `GET` | `/api/analytics/overview` & `/tracking` | Prof | Cross-course analytics strictly scoped to professor's courses |

Legacy `/api/submissions/:assignmentId/initiate` and `/confirm` remain wired to the shared `submissions.service.ts` state machine.

---

## Motion & Performance (Measured)

Zero new animation libraries were added. All 6 signature moments use CSS transitions/keyframes, SVG `stroke-dashoffset`, the View Transitions API, and `@property`, honoring `prefers-reduced-motion` and pausing offscreen/when hidden.

- **Entry JS chunk reduction:** `789.9 kB` (`250.2 kB` gzip) -> **`31.12 kB` (`10.28 kB` gzip)** (`-95.9%` vs Round 1). Recharts (`395.5 kB` / `108.4 kB` gzip) loads only on `/professor/overview`.
- **Motion isolated strictly to auth canvas:** Replacing `@animate-ui` `Dialog`/`DropdownMenu` with native `radix-ui` primitives + CSS transitions shrank `vendor-motion` from `224.2 kB` (`76.6 kB` gzip) to `84.5 kB` (`30.3 kB` gzip) and removed it entirely from `index.html` preloads and all student/professor workspace routes.
- **Initial preloaded JS (`index.html`):** `index` (`10.28 kB`) + `vendor-ui` (`49.45 kB`) + `vendor-react` (`97.78 kB`) = **`157.5 kB` gzip** (with zero Google Fonts CDN roundtrips; self-hosted variable WOFF2 `Fraunces` + `Instrument Sans` + `Geist Mono` = `116.9 kB`).
- **Frame rate under 4x CPU slowdown (Playwright):** **61 FPS** (`49` frames / `801 ms`) on `/student`.
- **CLS (Playwright `PerformanceObserver`):** `0` on `/login`, `/student`, `/professor/courses/:id?tab=tracking`, and 360px mobile.

### Quality & Tests
- **Unified suite (`npm run test:all`):** 4 backend Vitest files (**27/27 tests** covering unit helpers, real Postgres integration, leader/ownership matrix, SQLi/JWT/CORS/413/400 security contracts, migration backfill, and seed idempotency) + **24 frontend helper assertions** (`format`, `viewTransition`, gender-aware DiceBear URL helper).
- **CI (`.github/workflows/ci.yml`):** Runs backend/frontend typechecks, builds, Postgres 16 service tests, frontend helper checks, and bundle isolation assertions (`vendor-charts` and `vendor-motion` banned from `index.html` preloads, entry chunk `< 15 kB` gzip).
- **Zero circular dependencies** (`madge --circular` clean across 41 frontend and 22 backend files).
- **Avatars:** Deterministic gender-aware DiceBear v9 (`micah`) SVGs with muted Terrain Atlas backgrounds, fixed `width`/`height`, and automatic offline initials fallback.

---

## Setup & Run Instructions

### Option 1: Docker Compose
```bash
cp .env.example .env
docker compose up --build
```
- Frontend: `http://localhost:8080`
- Backend API: `http://localhost:4100/api/health`
- PostgreSQL 16: host port `5433`

### Option 2: Local development
```bash
createdb joineazy_campus
createdb joineazy_campus_test

cd backend && cp ../.env.example .env
# Set DATABASE_URL and JWT_SECRET (16+ chars)
npm install && npm run db:migrate && npm run db:seed && npm run dev

# New terminal
cd frontend && npm install
VITE_SHOW_DEMO_LOGIN=true npm run dev
```

### Tests & media regeneration
```bash
cd backend && npm run typecheck && npm run build && npm test   # 27/27 pass against real Postgres
cd frontend && npm run typecheck && npm run build

# Regenerate README screenshots, GIF, and /login preview MP4s (requires dev servers running + ffmpeg)
node scripts/capture-media.mjs --record-demos
```

---

## Deployment & Demo Media Notes

- **Vercel Services (`vercel.json`):** Serves `frontend/dist` at `/` and Express (`backend/vercel.cjs`) at `/api/*`. During production builds (`VERCEL_ENV=production`), `backend/scripts/vercel-migrate.mjs` uses Neon's unpooled connection string with `pg_advisory_lock(8421002)` to run `002_courses_and_group_submissions.sql` and idempotent `seed.js` before traffic switches over.
- **Demo media:** `assets/screenshots/` (`2.8 MB` total) holds the committed README screenshots and walkthrough GIF (`round2-demo.gif`). `frontend/public/demo/demo.mp4` (`900 KB`) and `demo-mobile.mp4` (`306 KB`) power the `<video>` previews in the `About` footer of `/login`. Local audit notes, PDF outputs, and raw captures under `docs/` are gitignored and never pushed to the repo.
