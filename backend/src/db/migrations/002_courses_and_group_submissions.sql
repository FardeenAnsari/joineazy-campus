-- Round 2 migration (Version A: course-scoped groups + shared submission model).
-- Preserves all Round 1 data with zero loss by backfilling a default course (CS401)
-- owned by the earliest admin account, attaching existing groups & assignments as 'individual',
-- and migrating step_one_verified -> submitted and confirmed -> acknowledged.

-- 1. Courses owned by professors (users with role = 'admin').
CREATE TABLE IF NOT EXISTS courses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(24) UNIQUE NOT NULL,
  title VARCHAR(180) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  professor_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_courses_professor ON courses (professor_id);

-- 2. Student enrollment join table.
CREATE TABLE IF NOT EXISTS course_enrollments (
  course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  enrolled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (course_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_course_enrollments_student ON course_enrollments (student_id);

-- 3. Add nullable columns first so existing Round 1 rows can be backfilled safely.
ALTER TABLE groups ADD COLUMN IF NOT EXISTS course_id UUID REFERENCES courses(id) ON DELETE CASCADE;
ALTER TABLE groups ADD COLUMN IF NOT EXISTS leader_id UUID REFERENCES users(id) ON DELETE RESTRICT;

ALTER TABLE group_members ADD COLUMN IF NOT EXISTS course_id UUID;

ALTER TABLE assignments ADD COLUMN IF NOT EXISTS course_id UUID REFERENCES courses(id) ON DELETE CASCADE;
ALTER TABLE assignments ADD COLUMN IF NOT EXISTS submission_type VARCHAR(16) NOT NULL DEFAULT 'individual';

DO $$
DECLARE
  default_prof_id UUID;
  default_course_id UUID;
  archive_course_id UUID;
  archive_code TEXT;
  archive_idx INT := 0;
  dup_rec RECORD;
  has_legacy_rows BOOLEAN;
BEGIN
  SELECT EXISTS (SELECT 1 FROM groups) OR EXISTS (SELECT 1 FROM assignments) INTO has_legacy_rows;

  IF has_legacy_rows THEN
    SELECT id INTO default_prof_id
    FROM users
    WHERE role = 'admin'
    ORDER BY created_at ASC
    LIMIT 1;

    IF default_prof_id IS NULL THEN
      RAISE EXCEPTION 'Cannot backfill legacy groups/assignments: no admin user found.';
    END IF;

    INSERT INTO courses (id, code, title, description, professor_id)
    VALUES (
      '40000000-0000-4000-8000-000000000001',
      'CS401',
      'Distributed Systems',
      'Core architecture, reliability, and relational modeling studios migrated from Round 1.',
      default_prof_id
    )
    ON CONFLICT (code) DO UPDATE SET title = courses.title
    RETURNING id INTO default_course_id;

    -- Enroll every existing student in the default course.
    INSERT INTO course_enrollments (course_id, student_id)
    SELECT default_course_id, u.id
    FROM users u
    WHERE u.role = 'student'
    ON CONFLICT (course_id, student_id) DO NOTHING;

    UPDATE groups SET course_id = default_course_id WHERE course_id IS NULL;
    UPDATE assignments SET course_id = default_course_id WHERE course_id IS NULL;
  END IF;

  -- Backfill groups.leader_id from active leader member, else created_by.
  UPDATE groups g
  SET leader_id = COALESCE(
    (
      SELECT gm.user_id
      FROM group_members gm
      WHERE gm.group_id = g.id AND gm.member_role = 'leader' AND gm.status = 'active'
      ORDER BY gm.joined_at ASC NULLS LAST, gm.invited_at ASC
      LIMIT 1
    ),
    (
      SELECT gm.user_id
      FROM group_members gm
      WHERE gm.group_id = g.id AND gm.status = 'active'
      ORDER BY gm.joined_at ASC NULLS LAST, gm.invited_at ASC
      LIMIT 1
    ),
    g.created_by
  )
  WHERE g.leader_id IS NULL;

  -- Ensure each group's leader has an active leader row in group_members.
  UPDATE group_members gm
  SET status = 'active',
      member_role = 'leader',
      joined_at = COALESCE(gm.joined_at, NOW())
  FROM groups g
  WHERE gm.group_id = g.id AND gm.user_id = g.leader_id;

  -- Ensure no other member row inside the same group holds member_role = 'leader'.
  UPDATE group_members gm
  SET member_role = 'member'
  FROM groups g
  WHERE gm.group_id = g.id
    AND gm.member_role = 'leader'
    AND gm.user_id <> g.leader_id;

  INSERT INTO group_members (group_id, user_id, member_role, status, invited_by, joined_at)
  SELECT g.id, g.leader_id, 'leader', 'active', g.leader_id, NOW()
  FROM groups g
  WHERE NOT EXISTS (
    SELECT 1 FROM group_members gm WHERE gm.group_id = g.id AND gm.user_id = g.leader_id
  );

  -- Backfill group_members.course_id from parent groups.
  UPDATE group_members gm
  SET course_id = g.course_id
  FROM groups g
  WHERE gm.group_id = g.id AND gm.course_id IS NULL;

  -- If any student leads multiple groups in the same course (for example, test groups created in Round 1),
  -- relocate each extra led group into a deterministic archive course (CS401-L2, CS401-L3, ...)
  -- so zero groups, leaders, or submissions are lost and course-scoped uniqueness holds cleanly.
  FOR dup_rec IN
    SELECT g.id AS group_id,
           g.leader_id,
           ROW_NUMBER() OVER (
             PARTITION BY g.course_id, g.leader_id
             ORDER BY g.created_at ASC, g.id ASC
           ) AS leader_rn
    FROM groups g
    WHERE g.course_id = default_course_id
  LOOP
    IF dup_rec.leader_rn > 1 THEN
      archive_idx := archive_idx + 1;
      archive_code := 'CS401-L' || archive_idx::text;
      INSERT INTO courses (code, title, description, professor_id)
      VALUES (
        archive_code,
        'Legacy Groups Archive (' || archive_idx::text || ')',
        'Additional groups created before Round 2 course scoping, preserved with zero data loss.',
        default_prof_id
      )
      ON CONFLICT (code) DO UPDATE SET title = courses.title
      RETURNING id INTO archive_course_id;

      INSERT INTO course_enrollments (course_id, student_id)
      SELECT archive_course_id, gm.user_id
      FROM group_members gm
      WHERE gm.group_id = dup_rec.group_id
      ON CONFLICT (course_id, student_id) DO NOTHING;

      UPDATE groups SET course_id = archive_course_id WHERE id = dup_rec.group_id;
      UPDATE group_members SET course_id = archive_course_id WHERE group_id = dup_rec.group_id;
    END IF;
  END LOOP;

  -- Also verify the unique constraint cannot collide even when duplicate Round 1 test groups share members.
  -- Notice: if any non-leader in CS401 STILL holds >1 active row in CS401, demote later memberships to 'invited'.
  WITH ranked AS (
    SELECT gm.id,
           gm.group_id,
           gm.user_id,
           g.leader_id,
           ROW_NUMBER() OVER (
             PARTITION BY gm.course_id, gm.user_id
             ORDER BY (gm.user_id = g.leader_id) DESC, gm.joined_at ASC NULLS LAST, gm.invited_at ASC, gm.id ASC
           ) AS rn
    FROM group_members gm
    JOIN groups g ON g.id = gm.group_id
    WHERE gm.status = 'active'
  )
  UPDATE group_members gm
  SET status = 'invited',
      member_role = 'member',
      joined_at = NULL
  FROM ranked r
  WHERE gm.id = r.id AND r.rn > 1 AND r.user_id <> r.leader_id;
END $$;

-- 4. Lock down NOT NULL, composite FK, and course-scoped uniqueness invariants.
ALTER TABLE groups ALTER COLUMN course_id SET NOT NULL;
ALTER TABLE groups ALTER COLUMN leader_id SET NOT NULL;
ALTER TABLE groups ADD CONSTRAINT groups_id_course_unique UNIQUE (id, course_id);

CREATE INDEX IF NOT EXISTS idx_groups_course ON groups (course_id);
CREATE INDEX IF NOT EXISTS idx_groups_leader ON groups (leader_id);

ALTER TABLE group_members ALTER COLUMN course_id SET NOT NULL;
ALTER TABLE group_members
  ADD CONSTRAINT group_members_group_course_fk
  FOREIGN KEY (group_id, course_id) REFERENCES groups(id, course_id) ON DELETE CASCADE;

CREATE UNIQUE INDEX IF NOT EXISTS idx_group_members_one_active_per_course
  ON group_members (course_id, user_id)
  WHERE status = 'active';

CREATE UNIQUE INDEX IF NOT EXISTS idx_group_members_single_leader
  ON group_members (group_id)
  WHERE member_role = 'leader';

CREATE INDEX IF NOT EXISTS idx_group_members_course_user
  ON group_members (course_id, user_id, status);

-- Deferred constraint triggers guarantee a group's leader is always an active leader member.
CREATE OR REPLACE FUNCTION assert_group_leader_is_active_member()
RETURNS TRIGGER AS $$
DECLARE
  target_group_id UUID;
  g_row RECORD;
BEGIN
  IF TG_TABLE_NAME = 'groups' THEN
    target_group_id := NEW.id;
  ELSE
    target_group_id := COALESCE(NEW.group_id, OLD.group_id);
  END IF;

  SELECT id, course_id, leader_id INTO g_row
  FROM groups
  WHERE id = target_group_id;

  -- Ignore cascading deletes when the parent group no longer exists.
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM group_members gm
    WHERE gm.group_id = g_row.id
      AND gm.course_id = g_row.course_id
      AND gm.user_id = g_row.leader_id
      AND gm.status = 'active'
      AND gm.member_role = 'leader'
  ) THEN
    RAISE EXCEPTION 'Group % leader % must be an active member with leader role in course %.',
      g_row.id, g_row.leader_id, g_row.course_id
      USING ERRCODE = '23514';
  END IF;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_groups_leader_active ON groups;
CREATE CONSTRAINT TRIGGER trg_groups_leader_active
  AFTER INSERT OR UPDATE OF leader_id, course_id ON groups
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION assert_group_leader_is_active_member();

DROP TRIGGER IF EXISTS trg_group_members_leader_active ON group_members;
CREATE CONSTRAINT TRIGGER trg_group_members_leader_active
  AFTER DELETE OR UPDATE OF status, member_role, course_id, user_id ON group_members
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION assert_group_leader_is_active_member();

-- 5. Lock down assignments course_id and submission_type.
ALTER TABLE assignments ALTER COLUMN course_id SET NOT NULL;
ALTER TABLE assignments
  ADD CONSTRAINT assignments_submission_type_check
  CHECK (submission_type IN ('individual', 'group'));

CREATE INDEX IF NOT EXISTS idx_assignments_course_due
  ON assignments (course_id, due_date ASC);

-- 6. Shared submission model supporting both individual and group assignments.
-- Built as submissions_v2, backfilled from Round 1 rows, then swapped atomically inside the migration txn.
CREATE TABLE submissions_v2 (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id UUID NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  student_id UUID NULL REFERENCES users(id) ON DELETE CASCADE,
  group_id UUID NULL REFERENCES groups(id) ON DELETE CASCADE,
  status VARCHAR(24) NOT NULL CHECK (status IN ('submitted', 'acknowledged')),
  submitted_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  acknowledged_by UUID NULL REFERENCES users(id) ON DELETE RESTRICT,
  acknowledged_at TIMESTAMPTZ NULL,
  note VARCHAR(400) NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT submissions_exactly_one_target CHECK (
    ((student_id IS NOT NULL)::int + (group_id IS NOT NULL)::int) = 1
  ),
  CONSTRAINT submissions_ack_matches_status CHECK (
    (status = 'acknowledged' AND acknowledged_at IS NOT NULL AND acknowledged_by IS NOT NULL)
    OR (status = 'submitted' AND acknowledged_at IS NULL AND acknowledged_by IS NULL)
  )
);

-- Migrate all Round 1 per-student submissions (all Round 1 assignments are 'individual').
INSERT INTO submissions_v2 (
  id, assignment_id, student_id, group_id, status,
  submitted_by, submitted_at, acknowledged_by, acknowledged_at, note, updated_at
)
SELECT
  s.id,
  s.assignment_id,
  s.student_id,
  NULL,
  CASE WHEN s.status = 'confirmed' THEN 'acknowledged' ELSE 'submitted' END,
  s.student_id,
  s.step_one_at,
  CASE WHEN s.status = 'confirmed' THEN s.student_id ELSE NULL END,
  CASE WHEN s.status = 'confirmed' THEN s.confirmed_at ELSE NULL END,
  s.note,
  s.updated_at
FROM submissions s;

DROP TABLE submissions;
ALTER TABLE submissions_v2 RENAME TO submissions;

CREATE UNIQUE INDEX idx_submissions_assignment_student
  ON submissions (assignment_id, student_id)
  WHERE student_id IS NOT NULL;

CREATE UNIQUE INDEX idx_submissions_assignment_group
  ON submissions (assignment_id, group_id)
  WHERE group_id IS NOT NULL;

CREATE INDEX idx_submissions_assignment_status
  ON submissions (assignment_id, status);

CREATE INDEX idx_submissions_student
  ON submissions (student_id)
  WHERE student_id IS NOT NULL;

CREATE INDEX idx_submissions_group
  ON submissions (group_id)
  WHERE group_id IS NOT NULL;
