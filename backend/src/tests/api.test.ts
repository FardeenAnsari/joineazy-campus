/**
 * End-to-end API integration tests running against the isolated joineazy_campus_test database.
 * Verifies auth, RBAC guards, group invite/instant-add flows, assignment targeting,
 * and server-enforced two-step submission confirmation.
 */
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';

// Point tests strictly at the dedicated test database before importing app/pool.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://wasim@localhost:5432/joineazy_campus_test';
process.env.JWT_SECRET = 'test-secret-key-joineazy-campus-integration-2026';

const { createApp } = await import('../createApp.js');
const { runMigrations } = await import('../db/migrate.js');
const { seedDatabase } = await import('../db/seed.js');
const { pool, closePool } = await import('../config/db.js');

const app = createApp();

let adminToken = '';
let studentToken = '';
let secondStudentToken = '';
let secondStudentId = '';
let createdGroupId = '';
let targetedAssignmentId = '';

beforeAll(async () => {
  await runMigrations();
  // Clean only our dedicated test database tables before seeding a deterministic fixture.
  await pool.query(
    'TRUNCATE TABLE submissions, assignment_target_groups, assignments, group_members, groups, users RESTART IDENTITY CASCADE'
  );
  await seedDatabase();

  const adminLogin = await request(app).post('/api/auth/login').send({
    email: 'prof.mehta@joineazy.edu',
    password: 'CampusAdmin!26',
  });
  expect(adminLogin.status).toBe(200);
  adminToken = adminLogin.body.token;
});

afterAll(async () => {
  await closePool();
});

describe('Joineazy Campus API', () => {
  it('reports healthy database connectivity', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.database).toBe('connected');
  });

  it('registers students and ignores attempted role escalation', async () => {
    const res = await request(app).post('/api/auth/register').send({
      fullName: 'Devika Menon',
      email: 'devika.menon@joineazy.edu',
      password: 'Password!123',
      studentId: 'CS2026-099',
      role: 'admin',
    });
    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('student');
    expect(res.body.user.studentId).toBe('CS2026-099');
    studentToken = res.body.token;

    const second = await request(app).post('/api/auth/register').send({
      fullName: 'Nikhil Rao',
      email: 'nikhil.rao@joineazy.edu',
      password: 'Password!123',
      studentId: 'CS2026-100',
    });
    expect(second.status).toBe(201);
    secondStudentToken = second.body.token;
    secondStudentId = second.body.user.id;
  });

  it('blocks students from accessing admin analytics or creating assignments', async () => {
    const analytics = await request(app)
      .get('/api/analytics/overview')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(analytics.status).toBe(403);

    const createAsgn = await request(app)
      .post('/api/assignments')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        title: 'Unauthorized Task',
        description: 'Should be rejected for student role.',
        dueDate: new Date(Date.now() + 86_400_000).toISOString(),
        onedriveUrl: 'https://onedrive.live.com/?id=unauth',
        targetScope: 'all',
      });
    expect(createAsgn.status).toBe(403);
  });

  it('creates a group, invites by student ID, and accepts the invite', async () => {
    const groupRes = await request(app)
      .post('/api/groups')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ name: 'Atlas Collective', description: 'Integration test squad' });
    expect(groupRes.status).toBe(201);
    createdGroupId = groupRes.body.group.id;

    const inviteRes = await request(app)
      .post(`/api/groups/${createdGroupId}/members`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ identifier: 'cs2026-100', mode: 'invite' });
    expect(inviteRes.status).toBe(201);
    expect(inviteRes.body.member.status).toBe('invited');
    expect(inviteRes.body.member.id).toBe(secondStudentId);

    const acceptRes = await request(app)
      .post(`/api/groups/${createdGroupId}/respond`)
      .set('Authorization', `Bearer ${secondStudentToken}`)
      .send({ decision: 'accept' });
    expect(acceptRes.status).toBe(200);
    expect(acceptRes.body.status).toBe('active');
  });

  it('targets an assignment to a specific group and enforces two-step submission', async () => {
    const asgnRes = await request(app)
      .post('/api/assignments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Atlas Sprint Demo Check',
        description: 'Upload sprint walkthrough video notes to OneDrive before confirming.',
        dueDate: new Date(Date.now() + 5 * 86_400_000).toISOString(),
        onedriveUrl: 'https://onedrive.live.com/?id=atlas-sprint',
        targetScope: 'groups',
        targetGroupIds: [createdGroupId],
      });
    expect(asgnRes.status).toBe(201);
    targetedAssignmentId = asgnRes.body.assignment.id;

    // Attempting Step 2 before Step 1 must fail with 409 Conflict.
    const bypassRes = await request(app)
      .post(`/api/submissions/${targetedAssignmentId}/confirm`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ confirmed: true, note: 'Tried skipping step 1' });
    expect(bypassRes.status).toBe(409);
    expect(bypassRes.body.error.code).toBe('STEP_ONE_REQUIRED');

    // Step 1 records intent.
    const step1 = await request(app)
      .post(`/api/submissions/${targetedAssignmentId}/initiate`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(step1.status).toBe(200);
    expect(step1.body.submission.status).toBe('step_one_verified');

    // Step 2 finalizes confirmation.
    const step2 = await request(app)
      .post(`/api/submissions/${targetedAssignmentId}/confirm`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ confirmed: true, note: 'Uploaded atlas-demo.pdf' });
    expect(step2.status).toBe(200);
    expect(step2.body.submission.status).toBe('confirmed');
    expect(step2.body.submission.confirmedAt).toBeTruthy();
  });

  it('exposes accurate filtered tracking and analytics to admins', async () => {
    const overview = await request(app)
      .get('/api/analytics/overview')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(overview.status).toBe(200);
    expect(overview.body.summary.totalGroups).toBeGreaterThanOrEqual(3);

    const tracking = await request(app)
      .get(`/api/analytics/tracking?assignmentId=${targetedAssignmentId}&groupId=${createdGroupId}&status=confirmed`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(tracking.status).toBe(200);
    expect(tracking.body.rows).toHaveLength(1);
    expect(tracking.body.rows[0].studentEmail).toBe('devika.menon@joineazy.edu');
  });
});
