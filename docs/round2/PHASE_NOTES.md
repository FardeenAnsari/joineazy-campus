# Round 2 Phase Notes

Every phase follows the mandatory thinking protocol: goal and constraints, assumptions, pre-mortem, edge-case matrix, alternatives, evidence, and adversarial self-review.

---

## Phase 0 — Recon, Architecture, Motion & Prototypes

### 1. Goal and constraints
- Extend **Joineazy Campus** (do not rewrite) into a Round 2 submission with **Version A: course-scoped groups** (one active group per student per course), a **shared submission table** supporting both `individual` and `group` assignments, **group leader–only acknowledgement** enforced at the API and DB layers, role-driven `redirectTo`, dedicated course & assignment pages, and a lightweight contour/topography motion system (≤ 15 kB gzip JS added; shrink the 790 kB main chunk).
- Preserve the Round 1 design system (Deep Spruce `#0C1110` / `#12201B`, warm off-white `#F3F5F2`, Signal Amber `#E58A3C`, Plus Jakarta Sans + Inter, Sonner, Motion).
- Hard deadline: **Saturday 26 Dec 2026, 11:30 AM IST**; feature freeze: **Friday 25 Dec, 6 PM IST**.
- Repo verified at commit `e72f96c`, local Postgres running on `localhost:5432` (with live Round 1 rows: 7 users, 2 groups, 5 group_members, 5 assignments, 2 assignment_target_groups, 11 submissions) and Vercel project `joineazy-campus` (`prj_q2Rwfz9tUUXExkTbyEQmJfRu4ZPd`) connected via MCP.
- Note on ground truth corrections from repo scan:
  - `motion` is `^14.2.0` (not 15); `index-B7chwUD7.js` is `789,878 B` (`250,179 B` gzip).
  - `docs/` was fully ignored in `.gitignore`; updated so `docs/round2/` and committed `docs/media/*.png` + `round2-demo.gif` are tracked while `docs/media/raw*` and heavy local MP4s remain ignored.
  - `frontend/public/demo/demo.mp4` (1.8 MB) and `demo-mobile.mp4` (746 KB) are committed and referenced directly by `AuthPage.tsx` `<video src="/demo/...">`; we will make the README accurately describe them and keep `VITE_SHOW_DEMO_LOGIN` gating demo quick-fill buttons.

### 2. Assumptions (and how we check them)
- **A1:** Local `joineazy_campus_test` can be truncated freely during Vitest runs; `joineazy_campus` contains Round 1 dev data that we will migrate in-place via `002_courses_and_group_submissions.sql` after snapshotting a backup verification test.
  - Check: run a dedicated migration test creating Round 1 tables/rows in a scratch schema inside `joineazy_campus_test`, applying `002`, and asserting row preservation.
- **A2:** Vercel Services (`vercel.json` routing `/api/*` → `backend/vercel.cjs` and `/*` → `frontend/dist`) already serves production at `https://joineazy-campus.vercel.app`.
  - Check: inspect Vercel deployment config and `/api/health` in Phase 6 before promoting.
- **A3:** No email/SMTP service is configured; group invites remain in-app with pending/accept/decline and optional instant-add inside a course context.
- **A4:** All Round 1 routes (`/assignments`, `/groups`, `/progress`, `/admin`, `/admin/assignments`, `/admin/submissions`) may still be bookmarked; keep safe redirects to the new routes (`/student`, `/professor`, etc.) where helpful, while backend keeps backward-compatible endpoints or clear mappings.
- **A5:** Existing Round 1 `admin` role name stays `'admin'` in PostgreSQL/JWT to avoid breaking existing tokens, while UI routes and copy call the persona **Professor** (`/professor`, `redirectTo: '/professor'`).

### 3. Pre-mortem — 5 most likely ways Phase 0/Round 2 fails or embarrasses in the interview
1. **Constraint drift in course-scoped groups:** A group member row gets inserted with a different `course_id` than its parent group, or a student ends up active in two groups in one course. *Mitigation:* composite FK `(group_id, course_id) REFERENCES groups(id, course_id)` + partial unique index `ON group_members (course_id, user_id) WHERE status = 'active'`.
2. **Double-acknowledge race / bypass:** Two browser tabs or a non-leader sends `POST /api/assignments/:id/acknowledge` concurrently or directly via `curl`. *Mitigation:* transaction with `SELECT ... FOR UPDATE` on the group/submission row, explicit `leader_id === req.user.id` check returning `403 NOT_GROUP_LEADER`, and idempotent return if already acknowledged.
3. **Migration 002 breaks on existing Round 1 data:** Existing `submissions` rows have `student_id NOT NULL` and `status IN ('step_one_verified', 'confirmed')`; naive `ALTER TABLE` fails if old check constraints or duplicate rows exist, or if a student was active in >1 group. *Mitigation:* deterministic default course backfill, deduplicating multiple active groups per student (keeping oldest active, demoting extras to `'invited'`), dropping old constraints by name, mapping `step_one_verified` → `submitted` and `confirmed` → `acknowledged`.
4. **Bundle bloat & janky motion on low-end mobile:** Keeping `TopographyBackground` (33 kB source + Motion springs + WebGL) and `AdminOverviewPage` (Recharts 405 kB) eagerly loaded slows TTI, or animating layout properties drops frames. *Mitigation:* lazy-load auth canvas, professor routes, and split Vite `manualChunks`; animate only `transform`, `opacity`, and small SVG `stroke-dashoffset`.
5. **Production drift or broken Vercel deploy:** Forgetting to run migration `002` against Neon before pushing frontend, or leaving `VITE_SHOW_DEMO_LOGIN` unset when reviewers expect demo quick-fill on the live login page (or accidentally shipping hardcoded credentials when flag is false). *Mitigation:* explicitly run and verify `002` + seed against production DB, gate demo accounts behind `VITE_SHOW_DEMO_LOGIN === 'true'`, set it intentionally on Vercel demo deployment, and verify every checklist clause against `https://joineazy-campus.vercel.app`.

### 4. Edge-case matrix (core domain rules)
| Actor | Assignment Type | State | Must happen |
| --- | --- | --- | --- |
| Student (enrolled, no group) | Group | Pending | Assignment page shows "Form or join a group" CTA; `POST /submit` returns `409 GROUP_REQUIRED` |
| Student (enrolled, active member, non-leader) | Group | Pending | Can `POST /submit` → moves group to `submitted`; UI shows "Waiting for <leader> to acknowledge" |
| Student (enrolled, active member, non-leader) | Group | Submitted | `POST /acknowledge` returns `403 NOT_GROUP_LEADER`; sees leader name and waiting copy (no dead button) |
| Student (enrolled, group leader) | Group | Pending | `POST /acknowledge` returns `409 SUBMIT_REQUIRED`; can `POST /submit` first |
| Student (enrolled, group leader) | Group | Submitted | `POST /acknowledge` succeeds, stores single group row, visible to all members via status poll / relay |
| Student (enrolled, leader of Group B) | Group | Submitted by Group A | Cannot affect Group A; resolves strictly to caller's active group in assignment's course |
| Student (joins group after acknowledgement) | Group | Acknowledged | Inherits group's `acknowledged` row immediately; UI clearly notes acknowledged before join date |
| Student (group of 1) | Group | Pending → Submitted → Ack | Creator is both member and leader; submits then acknowledges alone |
| Student (not enrolled in course) | Either | Any | `GET/POST` returns `403 NOT_ENROLLED` (hidden from `/api/courses` list) |
| Student (enrolled) | Individual | Pending → Submitted → Ack | Does both steps independently; own `student_id` row |
| Student / Professor | Either | Past due date | Allowed to submit/acknowledge late; `isLate` / `overdue` computed, never silently blocked |
| Professor (owns course) | Either | Submissions exist | `PUT` switching `submissionType` returns `409 SUBMISSION_TYPE_LOCKED` |
| Professor (does NOT own course) | Either | Any | `GET/POST/PUT/DELETE` course/assignment/tracking returns `403 NOT_COURSE_OWNER` |
| Any user | Any | Expired JWT mid-action | API returns `401`; frontend clears session, redirects to `/login?next=<path>` with toast |
| Student (wrong role URL `/professor`) | — | Signed in | Redirects to `/student` (server `redirectTo`) |
| Professor (wrong role URL `/student`) | — | Signed in | Redirects to `/professor` (server `redirectTo`) |

### 5. Alternatives considered for the 2 riskiest decisions
1. **Shared `submissions` table vs separate `individual_submissions` and `group_submissions` tables**
   - *Chosen:* Single `submissions` table with nullable `student_id` / `group_id`, `CHECK ((student_id IS NOT NULL)::int + (group_id IS NOT NULL)::int = 1)`, and two partial unique indexes.
   - *Why:* Matches the Round 2 prompt, keeps status-transition logic/constraints (`acknowledged_*` iff `status = 'acknowledged'`) in one place, eliminates `UNION ALL` bugs across tracking and analytics queries, and lets `acknowledge` lock one target row deterministically.
2. **Leader leaves a group: block leaving vs auto-transfer leadership**
   - *Chosen:* Auto-transfer to the oldest remaining active member inside the same transaction; if the leader is the **last** active member, allow leaving and mark the group deleted only if no submissions exist (or block deletion if submissions exist — actually allow leaving and delete empty unsubmitted group; if submissions exist, keep group? Wait: better to transfer `groups.leader_id` to oldest remaining active member; if the leader is the **only** active member and submissions exist, return `409 LEADER_CANNOT_LEAVE_WITH_SUBMISSIONS` so submission history never becomes orphaned, otherwise delete the empty group). Wait — simplest and cleanest rule: **if other active members exist, auto-transfer `leader_id` + `member_role = 'leader'` to the earliest-joined active member; if the leader is the only active member, allow leaving only when no group submissions exist (deleting the group), else block with `409` explaining submissions must be preserved.** Also add an explicit `POST /api/courses/:courseId/groups/:groupId/transfer-leader` endpoint? Keep minimal (only what's asked). Documented as ADR-003.

### 6. Evidence (Phase 0)
- Repo baseline tests: `cd backend && npm test` → `6 passed (6)` in `1.33s`.
- Baseline bundle sizes (`frontend/dist/assets`):
  - `index-B7chwUD7.js`: `789,878 B` (`250,179 B` gzip)
  - `AdminOverviewPage-Vfp39_Nr.js`: `404,813 B` (`110,850 B` gzip)
  - `AdminAssignmentsPage-FjatX2PD.js`: `22,730 B` (`6,115 B` gzip)
  - `AdminSubmissionsPage-CqmKfARY.js`: `7,730 B` (`2,893 B` gzip)
  - `index-DRTK3hqx.css`: `42,515 B` (`8,797 B` gzip)
- Hairline prototype (`docs/round2/prototypes/cairn.js` → `hairline-cairn.html`) validated and visually inspected (see Phase 0 completion summary below).
- Interactive `/prototype` picker (`docs/round2/prototypes/terrain-relay-picker.html`) built with 3 distinct axes for course-card terrain + group acknowledgement relay.

### 7. Adversarial self-review (Phase 0)
- Caught `.gitignore` ignoring all of `docs/` — fixed selectively so `docs/round2/` and selected `docs/media/` assets commit cleanly without accidentally staging 12 MB raw MP4s.
- Caught Round 1 `AuthPage.tsx` hardcoding `demo.mp4` from `frontend/public/demo/` while README claimed MP4s were gitignored — logged ADR-009 to reconcile.
- Caught `group_members` in Round 1 lacking `course_id` and `groups` lacking `leader_id` — designed migration `002` with composite FK + partial unique index + deferred/service leader invariant.

---

## Phase 1 — Database & Backend (Version A)

### 1. Goal and constraints
- Implement `002_courses_and_group_submissions.sql` (without editing `001`), upgrade `seed.ts`, return `redirectTo` from auth endpoints, add `courses` module, enforce course-scoped groups + leader-only acknowledgement with `SELECT ... FOR UPDATE`, lock `submission_type` once submissions exist, add `GET /api/assignments/:id/status` with `ETag`, and verify everything against real PostgreSQL.

### 2. Assumptions checked
- Verified Round 1 dev DB `joineazy_campus` had 7 users, 2 groups, 5 group_members, 5 assignments, 2 target groups, 11 submissions.
- Verified `@types/express` v5 types `req.params.*` as `string | string[]`; fixed cleanly via Zod-inferred destructuring.

### 3. Pre-mortem mitigations verified
- Composite FK `(group_id, course_id)` + partial unique index `(course_id, user_id) WHERE status = 'active'` prevent cross-course drift and multi-group membership.
- Deferred constraint triggers (`trg_groups_leader_active`, `trg_group_members_leader_active`) verify `leader_id` stays an active leader member at transaction commit.
- Unique single-leader index `idx_group_members_single_leader` avoids duplicate leaders; leadership transfer deletes old leader row *before* promoting the successor so the unique index never collides.
- `submissions` XOR check + partial unique indexes + `FOR UPDATE` locking guarantee exactly one row per assignment/target under concurrent requests.

### 4. Evidence (real command outputs)
- `cd backend && npm run typecheck && npm run build && npm test`: **2 test files passed, 11/11 tests passed** in `1.83s` (`api.test.ts` 10 tests, `migration.test.ts` 1 test).
- `joineazy_campus` migrated + double-seeded idempotently:
  - Before: `users=7, groups=2, group_members=5, assignments=5, assignment_target_groups=2, submissions=11`.
  - After: `users=14 (2 profs, 12 students), courses=4, course_enrollments=26, groups=8, group_members=19, assignments=12, assignment_target_groups=2, submissions=20`.
- `npm run build:vercel`: `vercel.cjs` built in `45ms`.

### 5. Adversarial self-review (Phase 1)
- Checked `DELETE /api/groups/:id/members/:userId`: caught that updating the new leader's `member_role` *before* deleting the departing leader would collide with `idx_group_members_single_leader`. Reordered DELETE → promote → update `groups.leader_id`.
- Checked `POST /api/assignments/:id/acknowledge` for a leader of *another* group: verified `Dev` (leader of Pulse Grid) cannot acknowledge Meridian Studio's row — query always resolves `targetGroupId` from the authenticated caller's own active membership in that course.
- Checked `POST /api/groups/:id/members`: blocks inviting unenrolled students with `400 NOT_ENROLLED` and double active membership with `409 ALREADY_IN_COURSE_GROUP`.
- Checked `PUT /api/assignments/:id`: returns `409 SUBMISSION_TYPE_LOCKED` if submissions already exist.
- Checked professor isolation across `/api/courses/:id*`, `/api/assignments*`, `/api/groups*`, and `/api/analytics/*`: all queries filter strictly on `courses.professor_id = req.user.id`.

---

## Phase 5 — Visual QA, Motion Audit, Break-UI & CLS Pass

### Evidence
- `scripts/capture-media.mjs` against live `localhost:5174`: `consoleErrorCount: 0`, `loginCls: 0`, `studentDashboardCls: 0`, `professorTrackingCls: 0`, `mobile360Cls: 0`, `mobile360Overflow: false`, `mobileAssignmentOverflow: false`, `inlineEmailError: true`, `studentWrongRoleRedirect: "/student"`, `professorWrongRoleRedirect: "/professor"`, `waitingStateVisible: true`, `groupAckVisible: true`, `reducedMotionActive: true`, `round2-demo.gif`: `4.15 MB`.
- Runtime break-test: expired JWT redirects to `/login?next=%2Fstudent%2Fcourses%2F40000000-0000-4000-8000-000000000001` with `localStorage` cleared and toast visible; 200% zoom (`640×480 @ 2x`) has zero horizontal overflow; **61 FPS** (`49` frames / `801 ms`) under **4× CPU throttling**; Priya (leader) sees `"Acknowledge for group"` while Aarav (non-leader) sees `"Waiting for Priya Nair to acknowledge"`.

### Bugs caught visually and fixed
1. **False `joinedAfterAck` badge on Query Craft:** `seed.ts` inserted `joined_at = NOW()` while backdating `acknowledged_at = NOW() - 90m`. Backdated seeded `joined_at` to `NOW() - 14 days` and guarded `joinedAfterAck` against the submitter and acknowledger IDs in both `submissions.service.ts` and `courses.routes.ts`.
2. **`"Next due"` wrapped & uneven 4th column on 1280px student grid:** switched grid to `sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4` and added `whitespace-nowrap shrink-0` to `"Next due"`.
3. **Tracking table student/group columns wrapped awkwardly:** added `whitespace-nowrap` to student name + leader crown and group cells.
4. **Tight wrapping on auth feature cards:** tightened copy per `/stop-slop`.
5. **Lazy-load boundary leak on `AuthTopographyCanvas`:** split it out of `CartographyLayers.tsx` so `index-*.js` dropped from `77.7 kB` to `58.2 kB` (`18.2 kB` gzip) and WebGL shaders only download on `/login` & `/register`.

---

## Phase 6 — Production Deployment & Final Audit

### Production Migration Lessons Caught & Fixed
1. **Live Round 1 multi-led groups (`2f8e8fe` → `5dce207`):** Neon dry-run rolled back cleanly inside its transaction because Aarav led more than one group in Round 1. Updated `002_courses_and_group_submissions.sql` with a PL/pgSQL loop relocating extra led groups (`leader_rn > 1`) into `CS401-L<n>` archive courses (`CS401-L1` on prod with `Team A`, 3 students, 0 assignments) — zero data loss.
2. **Live Round 1 manual signup collision (`5dce207` → `f566c7d`):** Migration `002` applied cleanly, then `seed.js` hit `23505 users_student_id_key` on `CS2026-007` (real Round 1 test signup). Reassigned new Round 2 fixture accounts to `CS2026-201..206` and added `ON CONFLICT DO NOTHING` on `users`, `courses`, and `group_members`.

### Live Production Verification (`https://joineazy-campus.vercel.app`, `dpl_2eDiHMT2j1ox4JYVcLYi6MiMqXtZ`, `f566c7d`)
- **Build log (`bld_qzwm2a9oq`):** `[seed] Round 2 campus data ready.`, `[vercel-migrate] Done.`, `index-Co8h1Lk4.js: 58.21 kB (18.22 kB gzip)`, total build `45s`.
- **Health & CORS:** `/api/health` → `200` (`database: connected`; cold `2678ms`, warm `1039ms`). Same-origin ACAO echoed; `https://evil.example.com` omitted (`null`).
- **Auth & ownership API matrix:**
  - Wrong credentials → `401`, invalid JWT → `401`.
  - Logins → `200` with `redirectTo: "/professor"` (Mehta, Rao) and `redirectTo: "/student"` (Aarav, Priya, Ananya).
  - Rao on Mehta's `CS401` tracking → `403 NOT_COURSE_OWNER`.
  - Aarav on un-enrolled `CS420` → `403 NOT_ENROLLED`.
  - Aarav (non-leader) ack on `CS412` Usability Synthesis with `{}` → `400 VALIDATION_ERROR`; with `{ confirmed: true }` → `403 NOT_GROUP_LEADER`.
  - `GET /api/assignments/:usability/status` → `200` + `ETag`, `If-None-Match` → `304`.
  - Ananya (ungrouped) submit on `CS401` Raft Lab → `409 GROUP_REQUIRED`.
  - `CS401` tracking → `200` (`55` rows total, `11` overdue); `/analytics` → `200` (`summary`, `assignmentCompletion`, `groupPerformance`).
- **Playwright live UI check:**
  - Demo quick-fill buttons visible (`VITE_SHOW_DEMO_LOGIN=true`), inline blur email validation works, `CLS: 0` on `/login`, `/student`, `/student` (360px), `/professor/courses/:id?tab=tracking`.
  - Student renders 4 real `<Link>` course cards (`CS401`, `CS401-L1`, `CS408`, `CS412`); Professor Mehta renders 3 real `<Link>` course cards (`CS401`, `CS401-L1`, `CS408`).
  - Wrong-role redirects verified both directions; expired JWT clears storage, shows toast, redirects to `/login?next=%2Fstudent%2Fcourses%2F40000000-0000-4000-8000-000000000001`.
  - Aarav sees `"Waiting for Priya Nair to acknowledge"`, Priya sees `"Acknowledge for group"`, Ananya sees `"Join or form a group in CS401"` CTA.
  - `mobile360Overflow: false`, `mobileAssignmentOverflow: false`, normal-flow `consoleErrors: []`.

### Honest Limitations / Manual Items
- `lighthouse` CLI is not installed locally; CLS (`0`), bundle sizes (`-92.6%`), and `61 FPS @ 4× CPU` were measured directly via Playwright and Vite build logs.
- No SMTP server is configured; group invitations are in-app only.
- `docs/submission/FardeenAnsari-Round2.pdf` has a demo video URL placeholder until the Round 2 video is recorded using `docs/round2/VIDEO_SCRIPT.md`.
- Did not mutate live Neon demo rows during audit (concurrency/idempotency/register duplicate checks verified via `api.test.ts` on `joineazy_campus_test`).


