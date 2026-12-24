# Round 2 Acceptance Checklist

Updated live at the end of every phase. Final audit walks every line against the **production URL** (`https://joineazy-campus.vercel.app`).

Legend: `[ ]` Pending · `[~]` In progress · `[x]` PASS (with evidence) · `[!]` FAIL / blocked

## 1.1 Authentication UX
- [ ] Login page with inline validation (on blur, then on change), clear errors, submit loader, network/wrong-creds/expired handling — Evidence: _pending_
- [ ] Register page with inline validation (on blur, then on change), duplicate email & student ID handling, submit loader — Evidence: _pending_
- [x] Backend `/api/auth/login` and `/api/auth/register` return `redirectTo` (`/student` or `/professor`) — Evidence: `backend/src/tests/api.test.ts` (`11/11 pass`)
- [ ] Frontend strictly follows server's `redirectTo` (no hardcoded role guess) — Evidence: _pending_
- [ ] Visiting a route of the wrong role redirects to that user's home — Evidence: _pending_
- [ ] JWT expiry on 401 clears session, redirects to `/login?next=<path>` with toast — Evidence: _pending_
- [ ] Seed demo quick-fill buttons gated behind `VITE_SHOW_DEMO_LOGIN` — Evidence: _pending_

## 1.2 Dashboards
- [ ] Student `/student`: responsive grid of enrolled course cards (1 col at 360px up to 3-4 cols on wide screens) — Evidence: _pending_
- [ ] Each student course card shows code, title, professor, next due assignment, progress bar/badge — Evidence: _pending_
- [ ] Each student course card is a real `<Link>` opening `/student/courses/:id` — Evidence: _pending_
- [ ] Professor `/professor`: courses being taught, student count, assignment count, status breakdown (acknowledged/submitted/pending/overdue), overall analytics strip — Evidence: _pending_
- [ ] Clicking a professor course opens `/professor/courses/:id` — Evidence: _pending_

## 1.3 Assignment Page
- [ ] Student `/student/assignments/:id` shows title, description, deadline, submission type (Individual / Group), OneDrive link, my status — Evidence: _pending_
- [ ] Clear next-step prompt, progress bar, acknowledgement status, animated state changes — Evidence: _pending_
- [ ] Group: any active member can record `submitted` — Evidence: _pending_
- [ ] Group: only group leader can `acknowledge`; stored once at group level and visible to all members (same status, who, when) — Evidence: _pending_
- [ ] Group: non-leader sees friendly `"Waiting for <leader name> to acknowledge"` state (no dead button) — Evidence: _pending_
- [ ] API enforces leader-only acknowledge with `403` — Evidence: _pending_
- [ ] Individual: student does both steps independently — Evidence: _pending_
- [ ] Ungrouped student on group assignment sees `"form or join a group"` CTA; submit blocked (`409`) — Evidence: _pending_

## 1.4 Progress Visualization
- [ ] Progress bars & badges on course cards, assignment page, professor tables — Evidence: _pending_
- [ ] Checkmark completion animation on acknowledgement — Evidence: _pending_
- [ ] Status communicated by text + icon (never colour alone) — Evidence: _pending_
- [ ] Same visual vocabulary for individual and group — Evidence: _pending_

## 2. Database (PostgreSQL)
- [x] `002_courses_and_group_submissions.sql` (never edited `001`) — Evidence: `backend/src/db/migrations/002_courses_and_group_submissions.sql`
- [x] `courses`, `course_enrollments` tables with FKs and indexes — Evidence: `psql` on `joineazy_campus` + `migration.test.ts`
- [x] `groups.course_id NOT NULL`, `groups.leader_id`, `UNIQUE(id, course_id)` — Evidence: `002_courses_and_group_submissions.sql`
- [x] `group_members.course_id`, composite FK `(group_id, course_id)`, partial unique index `(course_id, user_id) WHERE status='active'` — Evidence: `api.test.ts` (`ALREADY_IN_COURSE_GROUP`)
- [x] Leader-is-active-member invariant enforced in service + DB trigger — Evidence: `trg_groups_leader_active` + `api.test.ts`
- [x] `assignments.course_id`, `assignments.submission_type CHECK ('individual','group')` — Evidence: `002_courses_and_group_submissions.sql`
- [x] Shared `submissions` table: XOR `student_id`/`group_id`, partial unique indexes, `status IN ('submitted','acknowledged')`, `acknowledged_*` CHECK — Evidence: `migration.test.ts`
- [x] Migration backfill preserves Round 1 data with zero loss — Evidence: `joineazy_campus` before/after + `migration.test.ts`

## 3. Backend Logic & Tests
- [x] Professor CRUD assignments inside own courses only (`403` on other professor's course) — Evidence: `api.test.ts`
- [x] `GET /api/courses/:id/tracking?status=&groupId=` (`pending | submitted | acknowledged | overdue`) + `/analytics` — Evidence: `api.test.ts`
- [x] `GET /api/assignments/:id/status` with ETag/`If-None-Match` polling — Evidence: `api.test.ts` (`304` + new ETag on ack)
- [x] Race-safe & idempotent acknowledge (`SELECT ... FOR UPDATE` / transaction) — Evidence: `api.test.ts` (`Promise.all` yields 1 row)
- [x] All Vitest + Supertest tests passing against real Postgres (incl. leader 403, other group, non-enrolled, 409 before submit, idempotency, concurrent ack, visibility across members, prof isolation, filters, `redirectTo`, migration backfill) — Evidence: `11/11 pass` in `1.83s`

## 4. Motion & Performance
- [ ] No new animation library added; Round 2 JS added ≤ 15 kB gzip; main chunk reduced vs 790 kB (250 kB gzip) baseline — Evidence: _pending_
- [ ] 6 signature moments built, interruptible, paused offscreen/hidden, reduced-motion safe — Evidence: _pending_
- [ ] `docs/round2/MOTION.md` documented with measured costs — Evidence: _pending_
- [ ] Lighthouse mobile scores, CLS (target ~0), before/after bundle sizes recorded — Evidence: _pending_

## 5. Deliverables & Production Verification
- [ ] Updated `README.md` (UI/UX reasoning, setup Docker + local, committed screenshots + GIF in `docs/media/`, component Mermaid diagram, ER diagram, API table, Collections-to-tables note, motion/perf numbers, live URL, demo creds) — Evidence: _pending_
- [ ] `scripts/capture-media.mjs` regenerates media in one command — Evidence: _pending_
- [ ] Live Vercel deployment + Neon Postgres migration `002` + realistic seed verified end-to-end — Evidence: _pending_
- [ ] `docs/round2/VIDEO_SCRIPT.md` (3-5 min walkthrough) — Evidence: _pending_
- [ ] `<FullName>-Round2.pdf` built with `/latex-document-skill` — Evidence: _pending_
- [ ] `docs/round2/INTERVIEW_NOTES.md` (decisions, schema, leader ack logic, motion, trade-offs, 10 Q&A) — Evidence: _pending_
- [ ] Final honest production audit complete — Evidence: _pending_
