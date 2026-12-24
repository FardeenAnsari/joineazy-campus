# Round 2 Demo Video Script (4 minutes)

Target length: **3m 45s to 4m 30s**. Record at **1280×720** (plus a brief 360px mobile toggle at the end) against `https://joineazy-campus.vercel.app`. Keep two browser windows side by side for the live relay scene (Window A: Aarav non-leader, Window B: Priya leader).

## 0:00 – 0:30 · Opening & Auth UX
- **Screen:** `https://joineazy-campus.vercel.app/login`
- **Clicks:** Move mouse across the live contour background. Type `bad-email` into Campus Email and click Password to trigger inline validation on blur. Fix email to show the emerald underline. Click **Leader** quick-fill button (`aarav.sharma@joineazy.edu`) and submit.
- **Talking points:**
  - "This is Round 2 of Joineazy Campus, extended cleanly from Round 1 with course-scoped groups, a shared submission table, and leader-only group acknowledgement."
  - "Auth validates on blur then on change, accelerates the contour background while signing in, gates demo buttons behind `VITE_SHOW_DEMO_LOGIN`, and follows the server's `redirectTo` field (`/student` or `/professor`) instead of hardcoding role routes."

## 0:30 – 1:15 · Student Dashboard & Course Scope
- **Screen:** `/student`
- **Clicks:** Hover over `CS401`, `CS408` (emerald 100% summit tile), and `CS412`. Try typing `/professor` in the URL bar to show wrong-role redirect back to `/student`. Click `CS401` card to trigger the View Transitions unfold.
- **Talking points:**
  - "Each enrolled course card carries a deterministic contour tile generated from the course ID hash. Progress raises the elevation rings and lights a summit marker at 100%."
  - "Inside CS401, groups are scoped strictly to this course. A composite foreign key `(group_id, course_id)` and partial unique index guarantee one active group per student per course."

## 1:15 – 2:30 · Group Assignment & Live Leader Relay (Hero Moment)
- **Screen:** Split two windows on `CS412 → Studio Prototype Usability Synthesis`.
  - Window A (Aarav, non-leader member in Canvas Crew).
  - Window B (Priya, leader of Canvas Crew — or sign into Ananya first briefly on CS401 Raft Lab to show `"Form or join a group"`).
- **Clicks:** Show Window A's `"Waiting for Priya Nair to acknowledge"` panel (no dead button). In Window B, check the verification box and click **Acknowledge for group**. Watch Window B's ink stamp + relay ripple fire, then watch Window A's 10s ETag poll catch the update and play the received relay automatically.
- **Talking points:**
  - "Any active member can mark a group assignment `submitted`. Only the group leader can acknowledge; calling the endpoint as a non-leader returns `403 NOT_GROUP_LEADER`."
  - "The acknowledge handler locks the group and submission row with `SELECT ... FOR UPDATE` inside a transaction so concurrent clicks stay idempotent and write a single group row."
  - "Members poll `/api/assignments/:id/status` with `ETag`/`If-None-Match`, returning `304` when unchanged and playing the relay ripple the moment the leader acknowledges."

## 2:30 – 3:30 · Professor Dashboard, Tracking & Database
- **Screen:** Sign out, click **Professor** quick-fill (`prof.mehta@joineazy.edu`). Land on `/professor`. Click `CS401 → Tracking`. Toggle **Pending**, **Submitted**, **Acknowledged**, **Overdue**. Open **Assignments → Edit** on a task with submissions to show the locked **Submission type** toggle.
- **Talking points:**
  - "Professors see only courses they own; hitting another professor's course returns `403 NOT_COURSE_OWNER`."
  - "Both individual and group assignments share one `submissions` table with an XOR constraint (`student_id` or `group_id`) and two partial unique indexes. `pending` and `overdue` are derived at query time rather than stored."
  - "Switching submission type after rows exist returns `409 SUBMISSION_TYPE_LOCKED` to protect auditability."

## 3:30 – 4:10 · Engineering Quality & Wrap-Up
- **Screen:** Briefly show DevTools mobile 360px view on `/student` (1-column grid, zero overflow), then terminal `npm test` (`11/11 passed`) and Vite chunk sizes (`index` dropped from `790 kB` to `58 kB`).
- **Talking points:**
  - "All 11 Vitest + Supertest tests run against real PostgreSQL, including migration `002` backfill verification from Round 1 data."
  - "Entry JS shrunk by 92.6%, WebGL and Recharts are lazy-loaded, CLS is `0` across checked routes, and animations hold 61 FPS under 4x CPU slowdown."
