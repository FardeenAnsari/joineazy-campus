# Round 2 Interview Notes

Plain-language guide so you can explain every schema rule, API safeguard, motion choice, and trade-off confidently.

## Core Design Decisions
1. **Why Version A (course-scoped groups)?** A student often works with different teams in Distributed Systems and HCI. Scoping `groups` to `course_id` avoids cross-course ambiguity, lets invites search only enrolled classmates, and makes `UNIQUE(course_id, user_id) WHERE status='active'` trivial for PostgreSQL to enforce.
2. **Why one `submissions` table instead of two?** Individual and group submissions share the same lifecycle (`submitted` -> `acknowledged`), timestamps, and notes. One table with nullable `student_id`/`group_id`, an XOR `CHECK`, and two partial unique indexes centralizes invariants in one place and avoids `UNION ALL` bugs across tracking and analytics queries.
3. **Why derive `pending` and `overdue` instead of storing them?** Stored flags go stale the instant a deadline passes or a row is inserted. Computing `pending` as absence of a row and `overdue` as `due_date < NOW() AND status <> 'acknowledged'` keeps one source of truth.
4. **Why `SELECT ... FOR UPDATE` on acknowledge?** Two browser tabs clicking "Acknowledge" at the same millisecond would otherwise race. Locking the parent group row first, then the submission row, serializes both requests inside one transaction so only one update executes and both callers get the same timestamp and acknowledger.
5. **Why `ETag` polling instead of WebSockets?** Group acknowledgement changes at most once per assignment per team. A visibility-aware 10s poll returning `304 Not Modified` costs almost nothing, works seamlessly on serverless Vercel functions (no persistent socket server needed), and pauses automatically when the tab is hidden.
6. **Why no new animation library?** CSS transitions/keyframes, SVG `stroke-dashoffset`, and the View Transitions API deliver all 6 signature moments in ~4.3 kB gzip, stay on the compositor (`61 FPS` at 4x CPU throttling), and respect `prefers-reduced-motion`.

## 10 Likely Interview Questions & Honest Answers

1. **How do you prevent a non-leader from bypassing the UI and calling the acknowledge API directly?**
   The UI only hides the button for UX clarity. Inside `acknowledgeAssignment()` in `submissions.service.ts`, the server runs a transaction, looks up the caller's active group in the assignment's course, locks `groups` with `FOR UPDATE`, and checks `lockedGrp.leader_id === student.id`. Any mismatch throws `403 NOT_GROUP_LEADER`.
2. **What happens if a leader of Group B tries to acknowledge Group A's submission?**
   The request payload never accepts a `groupId` or `studentId`. The server resolves the target group strictly from `(assignment.course_id, req.user.id)` inside `group_members`. So Group B's leader can only ever touch Group B's own row.
3. **How does Postgres itself stop a member from drifting to another course or joining two groups in one course?**
   `groups` has `UNIQUE(id, course_id)`. `group_members` has a composite FK `(group_id, course_id) REFERENCES groups(id, course_id)` plus a partial unique index `ON group_members (course_id, user_id) WHERE status = 'active'`.
4. **How do you guarantee a group's leader is always an active member?**
   Two ways: transaction logic in `groups.routes.ts`, and `DEFERRABLE INITIALLY DEFERRED` constraint triggers on `groups` and `group_members` (`assert_group_leader_is_active_member()`). Deferring lets group creation insert both rows inside one transaction while blocking any commit that leaves a group without an active leader.
5. **What happens when a leader leaves their group?**
   If other active members exist, we delete the departing leader row *first* (to avoid colliding with the single-leader partial unique index), promote the earliest-joined active member to `member_role = 'leader'`, and update `groups.leader_id` in one transaction. If they are the sole member, an empty group with no submissions is deleted; if submissions exist, we return `409 LEADER_ONLY_MEMBER` to preserve history.
6. **How did you safely migrate Round 1 data without losing rows?**
   `002_courses_and_group_submissions.sql` never touches `001`. When legacy rows exist, it creates default course `CS401`, enrolls every existing student, attaches legacy assignments as `individual`, copies Round 1 `submissions` into `submissions_v2` (mapping `step_one_verified` -> `submitted` and `confirmed` -> `acknowledged`), drops the old table, and renames atomically inside the migration transaction. `migration.test.ts` proves this in an isolated schema.
7. **Why did you allow late submissions instead of blocking after the deadline?**
   Most university courses accept late uploads with a penalty marker. Blocking silently frustrates students and hides work from professors. We allow submission/acknowledgement and compute `isLate` (`submitted_at > due_date`) and `isOverdue` dynamically.
8. **Why block changing `submission_type` after submissions exist?**
   Converting individual rows into group rows (or vice versa) destroys audit history and creates ambiguous attribution. Returning `409 SUBMISSION_TYPE_LOCKED` forces an explicit decision instead of silent data loss.
9. **How did you cut the main bundle from 790 kB to 58 kB?**
   Added route-level `React.lazy`, configured Rollup `manualChunks` (`vendor-react`, `vendor-motion`, `vendor-ui`, `vendor-charts`), and extracted `AuthTopographyCanvas` into its own file so workspace routes never download the WebGL contour shader or Recharts.
10. **What trade-off or limitation still exists in this version?**
    Invites are in-app only (no SMTP email delivery), the 10s poll introduces up to 10s latency for passive members compared to WebSockets/SSE, and Vercel serverless cold starts incur one brief Postgres connection handshake on idle wakes.
