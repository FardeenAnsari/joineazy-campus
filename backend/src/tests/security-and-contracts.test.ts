/**
 * Security, API error-contract, negative-path, and seed-idempotency integration tests
 * against real PostgreSQL (joineazy_campus_test).
 */
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import jwt from 'jsonwebtoken';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://wasim@localhost:5432/joineazy_campus_test';
process.env.JWT_SECRET = 'test-secret-key-joineazy-campus-integration-2026';

const { createApp } = await import('../createApp.js');
const { runMigrations } = await import('../db/migrate.js');
const { seedDatabase } = await import('../db/seed.js');
const { pool, closePool } = await import('../config/db.js');

const app = createApp();
const CS401 = '40000000-0000-4000-8000-000000000001';
const MISSING_UUID = '99999999-9999-4999-8999-999999999999';

let studentToken = '';
let profToken = '';

function expectErrorShape(body: unknown, expectedCode?: string) {
  expect(body).toBeTypeOf('object');
  const err = (body as { error?: { code?: string; message?: string; stack?: unknown } }).error;
  expect(err).toBeDefined();
  expect(typeof err?.code).toBe('string');
  expect(typeof err?.message).toBe('string');
  expect(err?.stack).toBeUndefined();
  if (expectedCode) expect(err?.code).toBe(expectedCode);
}

beforeAll(async () => {
  await runMigrations();
  await pool.query(
    'TRUNCATE TABLE submissions, assignment_target_groups, assignments, group_members, groups, course_enrollments, courses, users RESTART IDENTITY CASCADE'
  );
  await seedDatabase();
  studentToken = (
    await request(app)
      .post('/api/auth/login')
      .send({ email: 'aarav.sharma@joineazy.edu', password: 'StudentPass!26' })
  ).body.token;
  profToken = (
    await request(app)
      .post('/api/auth/login')
      .send({ email: 'prof.mehta@joineazy.edu', password: 'CampusAdmin!26' })
  ).body.token;
});

afterAll(async () => {
  await closePool();
});

describe('Security, error contract & idempotency', () => {
  it('rejects unauthenticated requests across protected modules with consistent 401 envelope', async () => {
    for (const path of ['/api/auth/me', '/api/courses', '/api/groups', '/api/assignments', '/api/analytics/overview']) {
      const res = await request(app).get(path);
      expect(res.status).toBe(401);
      expectErrorShape(res.body);
    }
  });

  it('rejects tampered and expired JWT tokens cleanly without leaking internals', async () => {
    const forged = jwt.sign({ sub: MISSING_UUID, role: 'admin', email: 'evil@test.edu' }, 'wrong-secret');
    const expired = jwt.sign(
      { sub: '10000000-0000-4000-8000-000000000002', role: 'student', email: 'aarav.sharma@joineazy.edu' },
      process.env.JWT_SECRET!,
      { expiresIn: -10 }
    );

    const r1 = await request(app).get('/api/courses').set('Authorization', `Bearer ${forged}`);
    expect(r1.status).toBe(401);
    expectErrorShape(r1.body);

    const r2 = await request(app).get('/api/courses').set('Authorization', `Bearer ${expired}`);
    expect(r2.status).toBe(401);
    expectErrorShape(r2.body);
  });

  it('blocks student role from professor-only endpoints with 403', async () => {
    const r1 = await request(app).get('/api/analytics/overview').set('Authorization', `Bearer ${studentToken}`);
    expect(r1.status).toBe(403);
    expectErrorShape(r1.body);

    const r2 = await request(app)
      .post('/api/courses')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ code: 'HACK101', title: 'Unauthorized Course' });
    expect(r2.status).toBe(403);
    expectErrorShape(r2.body);
  });

  it('handles invalid UUID params, missing entities, and unknown routes with clean JSON errors', async () => {
    const badUuid = await request(app).get('/api/courses/not-a-uuid').set('Authorization', `Bearer ${studentToken}`);
    expect(badUuid.status).toBe(400);
    expectErrorShape(badUuid.body, 'VALIDATION_ERROR');

    const missingCourse = await request(app)
      .get(`/api/courses/${MISSING_UUID}`)
      .set('Authorization', `Bearer ${profToken}`);
    expect(missingCourse.status).toBe(404);
    expectErrorShape(missingCourse.body, 'COURSE_NOT_FOUND');

    const missingRoute = await request(app).get('/api/does-not-exist');
    expect(missingRoute.status).toBe(404);
    expectErrorShape(missingRoute.body);
  });

  it('neutralizes SQL injection attempts in login and search parameters', async () => {
    const loginSqli = await request(app)
      .post('/api/auth/login')
      .send({ email: "' OR '1'='1'--@joineazy.edu", password: "' OR '1'='1" });
    expect([400, 401]).toContain(loginSqli.status);
    expectErrorShape(loginSqli.body);

    const searchSqli = await request(app)
      .get(`/api/courses/${CS401}/students`)
      .query({ q: "'; DROP TABLE users; --" })
      .set('Authorization', `Bearer ${profToken}`);
    expect(searchSqli.status).toBe(200);
    expect(Array.isArray(searchSqli.body.students)).toBe(true);
    expect(searchSqli.body.students.length).toBe(0);

    const userCount = await pool.query<{ cnt: string }>('SELECT COUNT(*) AS cnt FROM users');
    expect(Number(userCount.rows[0]!.cnt)).toBeGreaterThanOrEqual(14);
  });

  it('rejects oversized request bodies (> 256kb) and malformed JSON cleanly', async () => {
    const huge = 'a'.repeat(300_000);
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'aarav.sharma@joineazy.edu', password: huge });
    expect(res.status).toBe(413);
    expectErrorShape(res.body, 'PAYLOAD_TOO_LARGE');

    const badJson = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{not valid json');
    expect(badJson.status).toBe(400);
    expectErrorShape(badJson.body, 'INVALID_JSON');
  });

  it('denies disallowed cross-origin requests via CORS policy', async () => {
    const res = await request(app).get('/api/health').set('Origin', 'https://malicious.example.com');
    expect(res.status).toBe(403);
    expectErrorShape(res.body, 'CORS_FORBIDDEN');
  });

  it('keeps database seed strictly idempotent across repeated runs', async () => {
    const countRows = async () => {
      const q = await pool.query<{
        users: string;
        courses: string;
        groups: string;
        assignments: string;
        submissions: string;
      }>(`SELECT
        (SELECT COUNT(*) FROM users) AS users,
        (SELECT COUNT(*) FROM courses) AS courses,
        (SELECT COUNT(*) FROM groups) AS groups,
        (SELECT COUNT(*) FROM assignments) AS assignments,
        (SELECT COUNT(*) FROM submissions) AS submissions`);
      return q.rows[0]!;
    };

    const before = await countRows();
    await seedDatabase();
    const after = await countRows();
    expect(after).toEqual(before);
  });
});
