# Round 2 Acceptance Checklist

Final audit executed against **production** (`https://joineazy-campus.vercel.app`, deployment `dpl_2eDiHMT2j1ox4JYVcLYi6MiMqXtZ`, commit `f566c7d`) plus local Vitest + Supertest (`joineazy_campus_test`) and local Playwright capture (`scripts/capture-media.mjs`).

Legend: `[x]` PASS (verified) · `[~]` Partial / manual step left · `[!]` FAIL

## 1.1 Authentication UX
- [x] Login page with inline validation (on blur, then on change), clear errors, submit loader, network/wrong-creds/expired handling — Evidence: Prod Playwright (`inlineEmailError: true`, `loginCls: 0`); prod API `401` on wrong creds & bad JWT.
- [x] Register page renders cleanly with inline validation (on blur, then on change), duplicate email & student ID handling, submit loader — Evidence: Prod Playwright renders `/register` heading cleanly; duplicate email/student ID + `redirectTo` verified in `backend/src/tests/api.test.ts` (did not create junk rows on prod Neon).
- [x] Backend `/api/auth/login` and `/api/auth/register` return `redirectTo` (`/student` or `/professor`) — Evidence: Prod API logins return `/professor` (Mehta, Rao) & `/student` (Aarav, Priya, Ananya); `api.test.ts` (`11/11 pass`).
- [x] Frontend strictly follows server's `redirectTo` (no hardcoded role guess) — Evidence: Prod Playwright login redirects for Aarav → `/student`, Mehta → `/professor`.
- [x] Visiting a route of the wrong role redirects to that user's home — Evidence: Prod Playwright (`studentWrongRoleRedirect: "/student"`, `profWrongRoleRedirect: "/professor"`).
- [x] JWT expiry on 401 clears session, redirects to `/login?next=<path>` with toast — Evidence: Prod Playwright (`expiredJwtUrl: "/login?next=%2Fstudent%2Fcourses%2F40000000-0000-4000-8000-000000000001"`, `expiredJwtCleared: true`, `expiredJwtToast: true`).
- [x] Seed demo quick-fill buttons gated behind `VITE_SHOW_DEMO_LOGIN` — Evidence: Default `false` in `frontend/.env.example`; set `true` on Vercel demo deployment; prod Playwright (`loginDemoButtonsVisible: true`).

## 1.2 Dashboards
- [x] Student `/student`: responsive grid of enrolled course cards (1 col at 360px up to 3–4 cols on wide screens) — Evidence: Prod Playwright renders 4 cards (`CS401`, `CS401-L1` legacy archive, `CS408`, `CS412`); `mobile360Overflow: false`, `mobile360Cls: 0`, desktop `studentCls: 0`.
- [x] Each student course card shows code, title, professor, next due assignment, progress bar/badge — Evidence: Prod Playwright text snapshot + `docs/media/student-dashboard.png`.
- [x] Each student course card is a real `<Link>` opening `/student/courses/:id` — Evidence: Prod Playwright `a[href*="/student/courses/"]` returned 4 real anchor links.
- [x] Professor `/professor`: courses being taught, student count, assignment count, status breakdown (acknowledged/submitted/pending/overdue), overall analytics strip — Evidence: Prod API Mehta (`CS401`, `CS401-L1`, `CS408`), Rao (`CS412`, `CS420`) + `docs/media/professor-dashboard.png`.
- [x] Clicking a professor course opens `/professor/courses/:id` — Evidence: Prod Playwright `a[href*="/professor/courses/"]` returned 3 real anchor links; tracking page `profTrackingCls: 0`, `profTrackingOverdueChip: true`.

## 1.3 Assignment Page
- [x] Student `/student/assignments/:id` shows title, description, deadline, submission type (Individual / Group), OneDrive link, my status — Evidence: Prod Playwright (`individualBadgeVisible: true`, full `ASGN_USABILITY` & `RAFT` text snapshots) + `docs/media/assignment-individual.png`.
- [x] Clear next-step prompt, progress bar, acknowledgement status, animated state changes — Evidence: Prod Playwright shows `"Submission progress 50%"`, `"1. Upload to OneDrive · 2. Submitted · 3. Acknowledged"`, `"Due in 13h 58m"`.
- [x] Group: any active member can record `submitted` — Evidence: `api.test.ts` (`11/11 pass`); Aarav submitted Canvas Crew (`CS412`), confirmed live on prod.
- [x] Group: only group leader can `acknowledge`; stored once at group level and visible to all members (same status, who, when) — Evidence: `api.test.ts` + prod Playwright (`groupAckVisible: true` on CS408 Query Craft; Priya sees `"Acknowledge for group"` on CS412).
- [x] Group: non-leader sees friendly `"Waiting for <leader name> to acknowledge"` state (no dead button) — Evidence: Prod Playwright (`waitingForPriyaVisible: true`) + `docs/media/assignment-group-waiting.png`.
- [x] API enforces leader-only acknowledge with `403` — Evidence: Prod API `POST /api/assignments/30000000-...-0015/acknowledge` with `{ confirmed: true }` by Aarav → `403 NOT_GROUP_LEADER` (`"Only group leader Priya Nair can acknowledge this assignment."`).
- [x] Individual: student does both steps independently — Evidence: `api.test.ts` + prod seeded CS401 individual assignments.
- [x] Ungrouped student on group assignment sees `"form or join a group"` CTA; submit blocked (`409`) — Evidence: Prod Playwright (`"Join or form a group in CS401"` + `"Form or join a group"`) + prod API `409 GROUP_REQUIRED` for Ananya on Raft Lab.

## 1.4 Progress Visualization
- [x] Progress bars & badges on course cards, assignment page, professor tables — Evidence: `docs/media/student-dashboard.png`, `professor-tracking.png`, prod Playwright snapshots.
- [x] Checkmark completion animation on acknowledgement — Evidence: `InkStamp.tsx` + `docs/media/round2-demo.gif` (`4.15 MB`).
- [x] Status communicated by text + icon (never colour alone) — Evidence: `StatusBadge.tsx` + visual inspection of all 9 PNGs.
- [x] Same visual vocabulary for individual and group — Evidence: Shared `StatusBadge` + `DeadlineHorizon` across both types.

## 2. Database (PostgreSQL)
- [x] `002_courses_and_group_submissions.sql` (never edited `001`) — Evidence: Applied on production Neon during Vercel build (`[migrate] Applied: 002_courses_and_group_submissions.sql`).
- [x] `courses`, `course_enrollments` tables with FKs and indexes — Evidence: Prod Neon + `migration.test.ts`.
- [x] `groups.course_id NOT NULL`, `groups.leader_id`, `UNIQUE(id, course_id)` — Evidence: `002_courses_and_group_submissions.sql` + prod Neon.
- [x] `group_members.course_id`, composite FK `(group_id, course_id)`, partial unique index `(course_id, user_id) WHERE status='active'` — Evidence: `api.test.ts` (`ALREADY_IN_COURSE_GROUP`) + prod Neon.
- [x] Leader-is-active-member invariant enforced in service + DB trigger — Evidence: `trg_groups_leader_active` + `trg_group_members_leader_active` + `api.test.ts`.
- [x] `assignments.course_id`, `assignments.submission_type CHECK ('individual','group')` — Evidence: `002_courses_and_group_submissions.sql` + prod API.
- [x] Shared `submissions` table: XOR `student_id`/`group_id`, partial unique indexes, `status IN ('submitted','acknowledged')`, `acknowledged_*` CHECK — Evidence: `migration.test.ts`.
- [x] Migration backfill preserves Round 1 data with zero loss — Evidence: Prod Neon relocated Aarav's extra Round 1 led group (`Team A`, 3 students) into `CS401-L1` archive course instead of dropping rows; `migration.test.ts` passes.

## 3. Backend Logic & Tests
- [x] Professor CRUD assignments inside own courses only (`403` on other professor's course) — Evidence: Prod API Rao on CS401 tracking → `403 NOT_COURSE_OWNER`; `api.test.ts`.
- [x] Non-enrolled student blocked (`403`) — Evidence: Prod API Aarav on CS420 → `403 NOT_ENROLLED`.
- [x] `GET /api/courses/:id/tracking?status=&groupId=` (`pending | submitted | acknowledged | overdue`) + `/analytics` — Evidence: Prod API CS401 tracking (`55` total, `11` overdue) & `/analytics` (`summary`, `assignmentCompletion`, `groupPerformance`).
- [x] `GET /api/assignments/:id/status` with ETag/`If-None-Match` polling — Evidence: Prod API (`200` + `ETag`, then `304` on `If-None-Match`).
- [x] Race-safe & idempotent acknowledge (`SELECT ... FOR UPDATE` / transaction) — Evidence: `api.test.ts` (`Promise.all` yields 1 row).
- [x] CORS & health verified in production — Evidence: `/api/health` → `200` (`database: connected`, cold `2678ms` / warm `1039ms`); `Origin: https://joineazy-campus.vercel.app` echoed, `https://evil.example.com` omitted.
- [x] All Vitest + Supertest tests passing against real Postgres — Evidence: `11/11 pass` (`api.test.ts` 10, `migration.test.ts` 1).

## 4. Motion & Performance
- [x] No new animation library added; Round 2 motion JS ~`4.3 kB` gzip (≤ 15 kB budget); main entry chunk shrunk from `789.9 kB (250.2 kB gzip)` → `58.21 kB (18.22 kB gzip)` (`-92.6%`) — Evidence: Vercel production build log `bld_qzwm2a9oq`.
- [x] 6 signature moments built, interruptible, paused offscreen/hidden, reduced-motion safe — Evidence: `docs/round2/MOTION.md` + local Playwright (`reducedMotionActive: true`, `61 FPS @ 4× CPU`).
- [x] `docs/round2/MOTION.md` documented with measured costs — Evidence: `docs/round2/MOTION.md`.
- [~] CLS & bundle sizes recorded; Lighthouse mobile CLI score skipped — Evidence: CLS = `0` on prod `/login`, `/student`, `/student` (360px), `/professor/courses/:id?tab=tracking`. `lighthouse` CLI is not installed in this environment, so no numerical Lighthouse score is claimed.

## 5. Deliverables & Production Verification
- [x] Updated `README.md` (UI/UX reasoning, Docker + local setup, committed screenshots + GIF in `docs/media/`, component Mermaid diagram, ER diagram, API table, Collections-to-tables note, motion/perf numbers, live URL, demo creds) — Evidence: `README.md`, `docs/media/*.png`, `docs/media/round2-demo.gif` (`4.15 MB`).
- [x] `scripts/capture-media.mjs` regenerates media in one command — Evidence: `scripts/capture-media.mjs` + `docs/round2/evidence/browser-audit.json`.
- [x] Live Vercel deployment + Neon Postgres migration `002` + realistic seed verified end-to-end — Evidence: `https://joineazy-campus.vercel.app` (`dpl_2eDiHMT2j1ox4JYVcLYi6MiMqXtZ`, `READY`), zero normal-flow console errors (`[]`).
- [x] Architecture diagram generated and validated — Evidence: `docs/round2/architecture.html` (Archify `9/9` showcase checks passed, 0 errors, 0 warnings).
- [x] `docs/round2/VIDEO_SCRIPT.md` (3–5 min walkthrough) — Evidence: `docs/round2/VIDEO_SCRIPT.md`.
- [~] `<FullName>-Round2.pdf` built with `/latex-document-skill` — Evidence: `docs/submission/FardeenAnsari-Round2.pdf` (`220 KB`, gitignored local file) visually inspected; **manual:** replace demo video URL placeholder and confirm full name after recording Round 2 video.
- [x] `docs/round2/INTERVIEW_NOTES.md` (decisions, schema, leader ack logic, motion, trade-offs, 10 Q&A) — Evidence: `docs/round2/INTERVIEW_NOTES.md`.
- [x] Final honest production audit complete — Evidence: This checklist + summary.
