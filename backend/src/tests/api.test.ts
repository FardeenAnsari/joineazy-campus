/**
 * End-to-end API integration tests running against the isolated joineazy_campus_test database.
 * Written before Round 2 leader/course route logic: covers role redirectTo, course ownership,
 * enrollment guards, course-scoped groups, leader-only acknowledgement, idempotency, concurrency,
 * member visibility, late joiner inheritance, status filters (incl. overdue), and ETag polling.
 */
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://wasim@localhost:5432/joineazy_campus_test';
process.env.JWT_SECRET = 'test-secret-key-joineazy-campus-integration-2026';

const { createApp } = await import('../createApp.js');
const { runMigrations } = await import('../db/migrate.js');
const { seedDatabase } = await import('../db/seed.js');
const { pool, closePool } = await import('../config/db.js');

const app = createApp();

// Seeded deterministic IDs matching db/seed.ts
const CS401 = '40000000-0000-4000-8000-000000000001';
const CS412 = '40000000-0000-4000-8000-000000000003';
const CS420 = '40000000-0000-4000-8000-000000000004';
const ASGN_RAFT = '30000000-0000-4000-8000-000000000011'; // CS401 group (Meridian submitted by Priya, Aarav leader)
const ASGN_USABILITY = '30000000-0000-4000-8000-000000000015'; // CS412 group (Canvas submitted by Aarav, Priya leader)
const ASGN_ETHICS = '30000000-0000-4000-8000-000000000004'; // CS401 overdue individual
const GRP_MERIDIAN = '20000000-0000-4000-8000-000000000001';
const GRP_PULSE = '20000000-0000-4000-8000-000000000003';

let mehtaToken = '';
let raoToken = '';
let aaravToken = '';
let priyaToken = '';
let ananyaToken = '';
let devToken = '';
let newStudentToken = '';
let newStudentId = '';

beforeAll(async () => {
  await runMigrations();
  await pool.query(
    'TRUNCATE TABLE submissions, assignment_target_groups, assignments, group_members, groups, course_enrollments, courses, users RESTART IDENTITY CASCADE'
  );
  await seedDatabase();

  const login = async (email: string, password: string) => {
    const res = await request(app).post('/api/auth/login').send({ email, password });
    expect(res.status).toBe(200);
    return res;
  };

  const mehta = await login('prof.mehta@joineazy.edu', 'CampusAdmin!26');
  expect(mehta.body.redirectTo).toBe('/professor');
  mehtaToken = mehta.body.token;

  const rao = await login('prof.rao@joineazy.edu', 'CampusAdmin!26');
  expect(rao.body.redirectTo).toBe('/professor');
  raoToken = rao.body.token;

  const aarav = await login('aarav.sharma@joineazy.edu', 'StudentPass!26');
  expect(aarav.body.redirectTo).toBe('/student');
  aaravToken = aarav.body.token;

  priyaToken = (await login('priya.nair@joineazy.edu', 'StudentPass!26')).body.token;
  ananyaToken = (await login('ananya.iyer@joineazy.edu', 'StudentPass!26')).body.token;
  devToken = (await login('dev.patel@joineazy.edu', 'StudentPass!26')).body.token;
});

afterAll(async () => {
  await closePool();
});

describe('Joineazy Campus Round 2 API', () => {
  it('reports healthy database connectivity', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.database).toBe('connected');
  });

  it('registers students with redirectTo=/student and rejects role escalation or duplicate email/studentId', async () => {
    const reg = await request(app).post('/api/auth/register').send({
      fullName: 'Devika Menon',
      email: 'devika.menon@joineazy.edu',
      password: 'Password!123',
      studentId: 'CS2026-099',
      role: 'admin',
    });
    expect(reg.status).toBe(201);
    expect(reg.body.user.role).toBe('student');
    expect(reg.body.redirectTo).toBe('/student');
    newStudentToken = reg.body.token;
    newStudentId = reg.body.user.id;

    const dupEmail = await request(app).post('/api/auth/register').send({
      fullName: 'Copy Email',
      email: 'devika.menon@joineazy.edu',
      password: 'Password!123',
    });
    expect(dupEmail.status).toBe(409);
    expect(dupEmail.body.error.code).toBe('EMAIL_IN_USE');

    const dupSid = await request(app).post('/api/auth/register').send({
      fullName: 'Copy Sid',
      email: 'copy.sid@joineazy.edu',
      password: 'Password!123',
      studentId: 'CS2026-099',
    });
    expect(dupSid.status).toBe(409);
    expect(dupSid.body.error.code).toBe('STUDENT_ID_IN_USE');
  });

  it('blocks non-enrolled students from viewing or acting on another course', async () => {
    // Aarav is NOT enrolled in CS420.
    const course = await request(app)
      .get(`/api/courses/${CS420}`)
      .set('Authorization', `Bearer ${aaravToken}`);
    expect(course.status).toBe(403);
    expect(course.body.error.code).toBe('NOT_ENROLLED');

    const unregCourseList = await request(app)
      .get('/api/courses')
      .set('Authorization', `Bearer ${newStudentToken}`);
    expect(unregCourseList.status).toBe(200);
    expect(unregCourseList.body.courses).toHaveLength(0);
  });

  it('isolates professors to their own courses (403 on other professor course)', async () => {
    // Dr. Rao tries to read/mutate Dr. Mehta's CS401.
    const getOther = await request(app)
      .get(`/api/courses/${CS401}`)
      .set('Authorization', `Bearer ${raoToken}`);
    expect(getOther.status).toBe(403);
    expect(getOther.body.error.code).toBe('NOT_COURSE_OWNER');

    const trackOther = await request(app)
      .get(`/api/courses/${CS401}/tracking`)
      .set('Authorization', `Bearer ${raoToken}`);
    expect(trackOther.status).toBe(403);

    const createOther = await request(app)
      .post(`/api/courses/${CS401}/assignments`)
      .set('Authorization', `Bearer ${raoToken}`)
      .send({
        title: 'Cross-Course Intrusion',
        description: 'Should be rejected because Dr. Rao does not own CS401.',
        dueDate: new Date(Date.now() + 86_400_000).toISOString(),
        onedriveUrl: 'https://onedrive.live.com/?id=blocked',
        submissionType: 'individual',
        targetScope: 'all',
      });
    expect(createOther.status).toBe(403);
  });

  it('blocks ungrouped students from submitting a group assignment', async () => {
    // Ananya is enrolled in CS401 but has no active group in CS401.
    const detail = await request(app)
      .get(`/api/assignments/${ASGN_RAFT}`)
      .set('Authorization', `Bearer ${ananyaToken}`);
    expect(detail.status).toBe(200);
    expect(detail.body.needsGroup).toBe(true);
    expect(detail.body.canSubmit).toBe(false);

    const submit = await request(app)
      .post(`/api/assignments/${ASGN_RAFT}/submit`)
      .set('Authorization', `Bearer ${ananyaToken}`);
    expect(submit.status).toBe(409);
    expect(submit.body.error.code).toBe('GROUP_REQUIRED');
  });

  it('enforces group leader-only acknowledge, blocks non-leader & other-group leader, and handles acknowledge-before-submit 409', async () => {
    // In CS401 Raft Lab: Meridian is already 'submitted' by Priya; Aarav is leader; Dev is leader of Pulse Grid (pending).
    // 1. Non-leader member Priya tries to acknowledge -> 403 NOT_GROUP_LEADER.
    const memberAck = await request(app)
      .post(`/api/assignments/${ASGN_RAFT}/acknowledge`)
      .set('Authorization', `Bearer ${priyaToken}`)
      .send({ confirmed: true, note: 'Member trying to ack' });
    expect(memberAck.status).toBe(403);
    expect(memberAck.body.error.code).toBe('NOT_GROUP_LEADER');

    // 2. Leader of another group (Dev / Pulse Grid) tries to acknowledge before Pulse submitted -> 409 SUBMIT_REQUIRED (cannot touch Meridian!).
    const otherGroupAck = await request(app)
      .post(`/api/assignments/${ASGN_RAFT}/acknowledge`)
      .set('Authorization', `Bearer ${devToken}`)
      .send({ confirmed: true });
    expect(otherGroupAck.status).toBe(409);
    expect(otherGroupAck.body.error.code).toBe('SUBMIT_REQUIRED');

    // Confirm Meridian is STILL only 'submitted', untouched by Dev or Priya.
    const merStatus = await request(app)
      .get(`/api/assignments/${ASGN_RAFT}/status`)
      .set('Authorization', `Bearer ${priyaToken}`);
    expect(merStatus.status).toBe(200);
    expect(merStatus.body.status).toBe('submitted');
    expect(merStatus.body.canAcknowledge).toBe(false);
    expect(merStatus.body.waitingForLeaderName).toContain('Aarav');

    // 3. In CS412 Canvas Crew, Aarav is a non-leader member and Priya is the leader.
    const aaravNonLeader = await request(app)
      .post(`/api/assignments/${ASGN_USABILITY}/acknowledge`)
      .set('Authorization', `Bearer ${aaravToken}`)
      .send({ confirmed: true });
    expect(aaravNonLeader.status).toBe(403);
    expect(aaravNonLeader.body.error.code).toBe('NOT_GROUP_LEADER');
  });

  it('acknowledges concurrently without duplicates, stays idempotent, and reflects to every group member + ETag 304', async () => {
    const beforePoll = await request(app)
      .get(`/api/assignments/${ASGN_RAFT}/status`)
      .set('Authorization', `Bearer ${priyaToken}`);
    const oldEtag = beforePoll.headers.etag;
    expect(oldEtag).toBeTruthy();

    const notModified = await request(app)
      .get(`/api/assignments/${ASGN_RAFT}/status`)
      .set('Authorization', `Bearer ${priyaToken}`)
      .set('If-None-Match', oldEtag);
    expect(notModified.status).toBe(304);

    // Concurrent acknowledge from leader Aarav (two tabs hitting at once).
    const [r1, r2] = await Promise.all([
      request(app)
        .post(`/api/assignments/${ASGN_RAFT}/acknowledge`)
        .set('Authorization', `Bearer ${aaravToken}`)
        .send({ confirmed: true, note: 'Leader verified traces' }),
      request(app)
        .post(`/api/assignments/${ASGN_RAFT}/acknowledge`)
        .set('Authorization', `Bearer ${aaravToken}`)
        .send({ confirmed: true, note: 'Second tab click' }),
    ]);
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r1.body.submission.status).toBe('acknowledged');
    expect(r2.body.submission.status).toBe('acknowledged');
    expect(r1.body.submission.acknowledgedAt).toBe(r2.body.submission.acknowledgedAt);

    // Exactly ONE row in PostgreSQL for (ASGN_RAFT, GRP_MERIDIAN).
    const dbCount = await pool.query(
      'SELECT COUNT(*)::int AS c FROM submissions WHERE assignment_id = $1 AND group_id = $2',
      [ASGN_RAFT, GRP_MERIDIAN]
    );
    expect(dbCount.rows[0].c).toBe(1);

    // Visible to non-leader member Priya immediately, with new ETag.
    const afterPoll = await request(app)
      .get(`/api/assignments/${ASGN_RAFT}/status`)
      .set('Authorization', `Bearer ${priyaToken}`)
      .set('If-None-Match', oldEtag);
    expect(afterPoll.status).toBe(200);
    expect(afterPoll.body.status).toBe('acknowledged');
    expect(afterPoll.body.acknowledgedByName).toBe('Aarav Sharma');
    expect(afterPoll.headers.etag).not.toBe(oldEtag);
  });

  it('prevents a member from holding two active groups in the same course and inherits status on late join', async () => {
    // Enroll Devika in CS401 and instant-add her to Meridian (after Raft was acknowledged).
    const enroll = await request(app)
      .post(`/api/courses/${CS401}/enroll`)
      .set('Authorization', `Bearer ${mehtaToken}`)
      .send({ identifier: 'devika.menon@joineazy.edu' });
    expect(enroll.status).toBe(201);

    const add = await request(app)
      .post(`/api/groups/${GRP_MERIDIAN}/members`)
      .set('Authorization', `Bearer ${aaravToken}`)
      .send({ identifier: 'CS2026-099', mode: 'instant' });
    expect(add.status).toBe(201);

    // Late joiner immediately sees Meridian's acknowledged Raft lab with joinedAfterAck = true.
    const lateDetail = await request(app)
      .get(`/api/assignments/${ASGN_RAFT}`)
      .set('Authorization', `Bearer ${newStudentToken}`);
    expect(lateDetail.status).toBe(200);
    expect(lateDetail.body.myStatus).toBe('acknowledged');
    expect(lateDetail.body.joinedAfterAck).toBe(true);

    // Trying to add Devika into Pulse Grid (same course CS401) must return 409 ALREADY_IN_COURSE_GROUP.
    const doubleGroup = await request(app)
      .post(`/api/groups/${GRP_PULSE}/members`)
      .set('Authorization', `Bearer ${devToken}`)
      .send({ identifier: 'CS2026-099', mode: 'instant' });
    expect(doubleGroup.status).toBe(409);
    expect(doubleGroup.body.error.code).toBe('ALREADY_IN_COURSE_GROUP');
  });

  it('blocks switching submissionType after submissions exist and enforces accurate tracking filters (incl. overdue)', async () => {
    const switchAttempt = await request(app)
      .put(`/api/assignments/${ASGN_RAFT}`)
      .set('Authorization', `Bearer ${mehtaToken}`)
      .send({
        title: 'Raft Leader Election Lab Report',
        description: 'Trying to switch type from group to individual after rows exist.',
        dueDate: new Date(Date.now() + 86_400_000).toISOString(),
        onedriveUrl: 'https://onedrive.live.com/?id=joineazy-cs401-raft-lab',
        submissionType: 'individual',
        targetScope: 'all',
      });
    expect(switchAttempt.status).toBe(409);
    expect(switchAttempt.body.error.code).toBe('SUBMISSION_TYPE_LOCKED');

    const overdue = await request(app)
      .get(`/api/courses/${CS401}/tracking?status=overdue`)
      .set('Authorization', `Bearer ${mehtaToken}`);
    expect(overdue.status).toBe(200);
    expect(overdue.body.rows.length).toBeGreaterThan(0);
    expect(overdue.body.rows.every((r: { assignmentId: string; status: string }) => r.assignmentId === ASGN_ETHICS && r.status !== 'acknowledged')).toBe(true);

    const ackOnly = await request(app)
      .get(`/api/courses/${CS401}/tracking?assignmentId=${ASGN_RAFT}&groupId=${GRP_MERIDIAN}&status=acknowledged`)
      .set('Authorization', `Bearer ${mehtaToken}`);
    expect(ackOnly.status).toBe(200);
    // Meridian has Aarav, Priya, and newly added Devika all inheriting the single group acknowledgement.
    expect(ackOnly.body.rows.length).toBe(3);
    expect(ackOnly.body.rows.every((r: { acknowledgedByName: string }) => r.acknowledgedByName === 'Aarav Sharma')).toBe(true);

    // Ensure non-enrolled student ID wasn't polluted into CS412 groups.
    const enrollCheck = await request(app)
      .post(`/api/groups/${GRP_MERIDIAN}/members`)
      .set('Authorization', `Bearer ${aaravToken}`)
      .send({ identifier: 'sanya.gupta@joineazy.edu', mode: 'invite' });
    expect(enrollCheck.status).toBe(400);
    expect(enrollCheck.body.error.code).toBe('NOT_ENROLLED');
  });

  it('auto-transfers leadership when the leader leaves a group with remaining active members', async () => {
    // Aarav leaves Meridian Studio; Priya (earliest active member) becomes leader.
    const leaveRes = await request(app)
      .delete(`/api/groups/${GRP_MERIDIAN}/members/10000000-0000-4000-8000-000000000002`)
      .set('Authorization', `Bearer ${aaravToken}`);
    expect(leaveRes.status).toBe(200);

    const gRow = await pool.query<{ leader_id: string }>('SELECT leader_id FROM groups WHERE id = $1', [GRP_MERIDIAN]);
    expect(gRow.rows[0]?.leader_id).toBe('10000000-0000-4000-8000-000000000003'); // Priya

    // Confirm Devika's user exists and clean up extra check.
    expect(newStudentId).toBeTruthy();
  });
});
