/**
 * Migration 002 backfill verification test.
 * Creates an isolated scratch schema inside joineazy_campus_test, seeds Round 1 tables & rows
 * (including a student with two active global groups), runs 002_courses_and_group_submissions.sql,
 * and asserts zero data loss and all new invariants hold.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TEST_DB_URL = process.env.TEST_DATABASE_URL || 'postgresql://wasim@localhost:5432/joineazy_campus_test';
const SCHEMA = 'mig_round2_verify';

let client: pg.Client;

beforeAll(async () => {
  client = new pg.Client({ connectionString: TEST_DB_URL });
  await client.connect();
  await client.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
  await client.query(`CREATE SCHEMA ${SCHEMA}`);
  await client.query(`SET search_path TO ${SCHEMA}, public`);
});

afterAll(async () => {
  try {
    await client.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
  } finally {
    await client.end();
  }
});

describe('Migration 002 backfill from Round 1', () => {
  it('preserves all Round 1 rows, maps statuses, backfills CS401, and deduplicates multiple active groups', async () => {
    const m001 = await fs.readFile(path.join(__dirname, '../db/migrations/001_initial_schema.sql'), 'utf8');
    const m002 = await fs.readFile(path.join(__dirname, '../db/migrations/002_courses_and_group_submissions.sql'), 'utf8');

    await client.query(m001);

    // Seed Round 1 rows: 1 admin, 2 students, 2 global groups (student 2 active in BOTH groups!), 1 assignment, 2 submissions.
    await client.query(`
      INSERT INTO users (id, student_id, full_name, email, password_hash, role) VALUES
        ('11111111-1111-4111-8111-111111111111', NULL, 'Prof Legacy', 'prof@legacy.edu', 'hash', 'admin'),
        ('22222222-2222-4222-8222-222222222222', 'CS-001', 'Alice', 'alice@legacy.edu', 'hash', 'student'),
        ('33333333-3333-4333-8333-333333333333', 'CS-002', 'Bob', 'bob@legacy.edu', 'hash', 'student');

      INSERT INTO groups (id, name, code, created_by) VALUES
        ('aaaa1111-1111-4111-8111-111111111111', 'Old Alpha', 'GRP-OLD1', '22222222-2222-4222-8222-222222222222'),
        ('bbbb1111-1111-4111-8111-111111111111', 'Old Beta', 'GRP-OLD2', '33333333-3333-4333-8333-333333333333'),
        ('ffff1111-1111-4111-8111-111111111111', 'Old Gamma', 'GRP-OLD3', '22222222-2222-4222-8222-222222222222');

      INSERT INTO group_members (group_id, user_id, member_role, status, joined_at) VALUES
        ('aaaa1111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', 'leader', 'active', NOW() - INTERVAL '10 days'),
        ('aaaa1111-1111-4111-8111-111111111111', '33333333-3333-4333-8333-333333333333', 'member', 'active', NOW() - INTERVAL '9 days'),
        ('bbbb1111-1111-4111-8111-111111111111', '33333333-3333-4333-8333-333333333333', 'leader', 'active', NOW() - INTERVAL '5 days'),
        ('ffff1111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', 'leader', 'active', NOW() - INTERVAL '2 days');

      INSERT INTO assignments (id, title, description, due_date, onedrive_url, target_scope, created_by) VALUES
        ('cccc1111-1111-4111-8111-111111111111', 'Legacy Task', 'Old description text here', NOW() + INTERVAL '2 days', 'https://onedrive.live.com/?id=legacy', 'all', '11111111-1111-4111-8111-111111111111');

      INSERT INTO submissions (id, assignment_id, student_id, group_id, status, step_one_at, confirmed_at, note) VALUES
        ('dddd1111-1111-4111-8111-111111111111', 'cccc1111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', 'aaaa1111-1111-4111-8111-111111111111', 'confirmed', NOW() - INTERVAL '2 hours', NOW() - INTERVAL '1 hour', 'Done!'),
        ('eeee1111-1111-4111-8111-111111111111', 'cccc1111-1111-4111-8111-111111111111', '33333333-3333-4333-8333-333333333333', 'aaaa1111-1111-4111-8111-111111111111', 'step_one_verified', NOW() - INTERVAL '30 minutes', NULL, 'In progress');
    `);

    await client.query('BEGIN');
    await client.query(m002);
    await client.query('COMMIT');

    const courses = await client.query('SELECT code, professor_id FROM courses ORDER BY code');
    expect(courses.rows[0].code).toBe('CS401');
    expect(courses.rows[0].professor_id).toBe('11111111-1111-4111-8111-111111111111');
    // Second led group (Old Gamma) relocated safely to CS401-L1 archive course.
    expect(courses.rows.some((r: { code: string }) => r.code === 'CS401-L1')).toBe(true);

    const enrollments = await client.query(
      "SELECT COUNT(*)::int AS c FROM course_enrollments ce JOIN courses c ON c.id = ce.course_id WHERE c.code = 'CS401'"
    );
    expect(enrollments.rows[0].c).toBe(2);

    const assignments = await client.query('SELECT submission_type, course_id FROM assignments');
    expect(assignments.rows[0].submission_type).toBe('individual');
    expect(assignments.rows[0].course_id).toBeTruthy();

    const subs = await client.query(
      'SELECT id, status, student_id, group_id, submitted_by, acknowledged_by, acknowledged_at, note FROM submissions ORDER BY id'
    );
    expect(subs.rows).toHaveLength(2);
    expect(subs.rows[0].status).toBe('acknowledged');
    expect(subs.rows[0].acknowledged_by).toBe('22222222-2222-4222-8222-222222222222');
    expect(subs.rows[0].group_id).toBeNull();
    expect(subs.rows[0].note).toBe('Done!');
    expect(subs.rows[1].status).toBe('submitted');
    expect(subs.rows[1].acknowledged_by).toBeNull();
    expect(subs.rows[1].acknowledged_at).toBeNull();

    // Leader stays active in their led group; partial unique index holds per (course_id, user_id).
    const activePerCourseStudent = await client.query(`
      SELECT course_id, user_id, COUNT(*)::int AS active_groups
      FROM group_members
      WHERE status = 'active'
      GROUP BY course_id, user_id
    `);
    for (const row of activePerCourseStudent.rows) {
      expect(row.active_groups).toBeLessThanOrEqual(1);
    }

    // Attempting to insert an invalid submission (both student_id and group_id) must fail.
    await expect(
      client.query(`
        INSERT INTO submissions (assignment_id, student_id, group_id, status, submitted_by)
        VALUES ('cccc1111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', 'aaaa1111-1111-4111-8111-111111111111', 'submitted', '22222222-2222-4222-8222-222222222222')
      `)
    ).rejects.toThrow();
  });
});
