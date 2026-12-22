-- Initial normalized relational schema for Joineazy Campus.
-- Supports role-based accounts (student/admin), student groups with invite/active lifecycle,
-- assignments targeted to all students or specific groups, and two-step submission confirmations.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Users (students and professors/admins)
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id VARCHAR(32) UNIQUE,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role VARCHAR(16) NOT NULL CHECK (role IN ('student', 'admin')),
  avatar_color VARCHAR(16) NOT NULL DEFAULT '#2A8C6A',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT student_id_required_for_students CHECK (
    (role = 'student' AND student_id IS NOT NULL AND length(trim(student_id)) >= 3)
    OR role = 'admin'
  )
);

CREATE INDEX IF NOT EXISTS idx_users_role ON users (role);
CREATE INDEX IF NOT EXISTS idx_users_email_lower ON users (lower(email));
CREATE INDEX IF NOT EXISTS idx_users_student_id_lower ON users (lower(student_id)) WHERE student_id IS NOT NULL;

-- 2. Groups formed by students
CREATE TABLE IF NOT EXISTS groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(120) NOT NULL,
  code VARCHAR(24) UNIQUE NOT NULL,
  description VARCHAR(500) NOT NULL DEFAULT '',
  created_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_groups_created_by ON groups (created_by);

-- 3. Group membership with invite lifecycle
CREATE TABLE IF NOT EXISTS group_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  member_role VARCHAR(16) NOT NULL CHECK (member_role IN ('leader', 'member')),
  status VARCHAR(16) NOT NULL CHECK (status IN ('invited', 'active')),
  invited_by UUID REFERENCES users(id) ON DELETE SET NULL,
  invited_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  joined_at TIMESTAMPTZ,
  UNIQUE (group_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_group_members_user_status ON group_members (user_id, status);
CREATE INDEX IF NOT EXISTS idx_group_members_group_status ON group_members (group_id, status);

-- 4. Assignments created by professors (admins)
CREATE TABLE IF NOT EXISTS assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(180) NOT NULL,
  description TEXT NOT NULL,
  due_date TIMESTAMPTZ NOT NULL,
  onedrive_url TEXT NOT NULL,
  target_scope VARCHAR(16) NOT NULL CHECK (target_scope IN ('all', 'groups')),
  created_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_assignments_due_date ON assignments (due_date ASC);

-- 5. Target groups join table (used when assignments.target_scope = 'groups')
CREATE TABLE IF NOT EXISTS assignment_target_groups (
  assignment_id UUID NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  PRIMARY KEY (assignment_id, group_id)
);

CREATE INDEX IF NOT EXISTS idx_assignment_target_groups_group ON assignment_target_groups (group_id);

-- 6. Two-step submission verification log per student per assignment
CREATE TABLE IF NOT EXISTS submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id UUID NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  group_id UUID REFERENCES groups(id) ON DELETE SET NULL,
  status VARCHAR(24) NOT NULL CHECK (status IN ('step_one_verified', 'confirmed')),
  step_one_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  confirmed_at TIMESTAMPTZ,
  note VARCHAR(400) NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (assignment_id, student_id),
  CONSTRAINT confirmed_timestamp_matches_status CHECK (
    (status = 'confirmed' AND confirmed_at IS NOT NULL)
    OR (status = 'step_one_verified' AND confirmed_at IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_submissions_assignment_status ON submissions (assignment_id, status);
CREATE INDEX IF NOT EXISTS idx_submissions_student ON submissions (student_id);
CREATE INDEX IF NOT EXISTS idx_submissions_group ON submissions (group_id) WHERE group_id IS NOT NULL;
