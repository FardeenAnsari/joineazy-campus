/**
 * Idempotent seed script with realistic Joineazy Campus demo data.
 * Safe to run multiple times: uses ON CONFLICT clauses and deterministic IDs.
 *
 * Demo credentials (documented in README and quick-fill buttons on Login):
 *   Admin   : prof.mehta@joineazy.edu  / CampusAdmin!26
 *   Student : aarav.sharma@joineazy.edu / StudentPass!26 (ID: CS2026-001, Team Meridian leader)
 *   Student : priya.nair@joineazy.edu   / StudentPass!26 (ID: CS2026-002, Team Meridian member)
 *   Student : rohan.verma@joineazy.edu  / StudentPass!26 (ID: CS2026-003, Team Meridian invited)
 *   Student : meera.kulkarni@joineazy.edu / StudentPass!26 (ID: CS2026-004, Vertex Lab leader)
 *   Student : kabir.das@joineazy.edu    / StudentPass!26 (ID: CS2026-005, Vertex Lab member)
 *   Student : ananya.iyer@joineazy.edu  / StudentPass!26 (ID: CS2026-006, ungrouped)
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { pool, closePool } from '../config/db.js';

const __filename = fileURLToPath(import.meta.url);

// Deterministic UUIDs make reseeding idempotent across local and Docker runs.
const IDS = {
  admin: '10000000-0000-4000-8000-000000000001',
  aarav: '10000000-0000-4000-8000-000000000002',
  priya: '10000000-0000-4000-8000-000000000003',
  rohan: '10000000-0000-4000-8000-000000000004',
  meera: '10000000-0000-4000-8000-000000000005',
  kabir: '10000000-0000-4000-8000-000000000006',
  ananya: '10000000-0000-4000-8000-000000000007',
  groupMeridian: '20000000-0000-4000-8000-000000000001',
  groupVertex: '20000000-0000-4000-8000-000000000002',
  asgnSystem: '30000000-0000-4000-8000-000000000001',
  asgnSql: '30000000-0000-4000-8000-000000000002',
  asgnReview: '30000000-0000-4000-8000-000000000003',
  asgnEthics: '30000000-0000-4000-8000-000000000004',
} as const;

export async function seedDatabase(): Promise<void> {
  const adminHash = await bcrypt.hash('CampusAdmin!26', 10);
  const studentHash = await bcrypt.hash('StudentPass!26', 10);

  const users = [
    { id: IDS.admin, sid: null, name: 'Dr. Vikram Mehta', email: 'prof.mehta@joineazy.edu', hash: adminHash, role: 'admin', color: '#E58A3C' },
    { id: IDS.aarav, sid: 'CS2026-001', name: 'Aarav Sharma', email: 'aarav.sharma@joineazy.edu', hash: studentHash, role: 'student', color: '#2A8C6A' },
    { id: IDS.priya, sid: 'CS2026-002', name: 'Priya Nair', email: 'priya.nair@joineazy.edu', hash: studentHash, role: 'student', color: '#2F7E7E' },
    { id: IDS.rohan, sid: 'CS2026-003', name: 'Rohan Verma', email: 'rohan.verma@joineazy.edu', hash: studentHash, role: 'student', color: '#C97B3A' },
    { id: IDS.meera, sid: 'CS2026-004', name: 'Meera Kulkarni', email: 'meera.kulkarni@joineazy.edu', hash: studentHash, role: 'student', color: '#3E6B5C' },
    { id: IDS.kabir, sid: 'CS2026-005', name: 'Kabir Das', email: 'kabir.das@joineazy.edu', hash: studentHash, role: 'student', color: '#6E7F75' },
    { id: IDS.ananya, sid: 'CS2026-006', name: 'Ananya Iyer', email: 'ananya.iyer@joineazy.edu', hash: studentHash, role: 'student', color: '#8C6239' },
  ];

  for (const u of users) {
    await pool.query(
      `INSERT INTO users (id, student_id, full_name, email, password_hash, role, avatar_color)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (id) DO NOTHING`,
      [u.id, u.sid, u.name, u.email, u.hash, u.role, u.color]
    );
  }

  // Two active collaborative teams.
  const groups = [
    {
      id: IDS.groupMeridian,
      name: 'Meridian Studio',
      code: 'GRP-MRD1',
      description: 'Systems engineering squad focusing on database design and API reliability.',
      createdBy: IDS.aarav,
    },
    {
      id: IDS.groupVertex,
      name: 'Vertex Lab',
      code: 'GRP-VTX2',
      description: 'Product architecture team covering UX flows, testing, and deployment.',
      createdBy: IDS.meera,
    },
  ];

  for (const g of groups) {
    await pool.query(
      `INSERT INTO groups (id, name, code, description, created_by)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (id) DO NOTHING`,
      [g.id, g.name, g.code, g.description, g.createdBy]
    );
  }

  // Memberships: Aarav + Priya active in Meridian, Rohan invited; Meera + Kabir active in Vertex.
  const members = [
    { groupId: IDS.groupMeridian, userId: IDS.aarav, role: 'leader', status: 'active', invitedBy: IDS.aarav, joined: true },
    { groupId: IDS.groupMeridian, userId: IDS.priya, role: 'member', status: 'active', invitedBy: IDS.aarav, joined: true },
    { groupId: IDS.groupMeridian, userId: IDS.rohan, role: 'member', status: 'invited', invitedBy: IDS.aarav, joined: false },
    { groupId: IDS.groupVertex, userId: IDS.meera, role: 'leader', status: 'active', invitedBy: IDS.meera, joined: true },
    { groupId: IDS.groupVertex, userId: IDS.kabir, role: 'member', status: 'active', invitedBy: IDS.meera, joined: true },
  ];

  for (const m of members) {
    await pool.query(
      `INSERT INTO group_members (group_id, user_id, member_role, status, invited_by, joined_at)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (group_id, user_id) DO NOTHING`,
      [m.groupId, m.userId, m.role, m.status, m.invitedBy, m.joined ? new Date().toISOString() : null]
    );
  }

  // Relative due dates keep the demo fresh regardless of when reviewers open the app.
  const daysFromNow = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

  const assignments = [
    {
      id: IDS.asgnSystem,
      title: 'Distributed Systems Architecture Dossier',
      description:
        'Submit a 6-page system architecture PDF detailing service boundaries, API failure recovery, PostgreSQL indexing strategy, and sequence diagrams. Upload the team dossier to OneDrive before confirming below.',
      dueDate: daysFromNow(4),
      url: 'https://onedrive.live.com/?id=joineazy-cs401-architecture-dossier',
      scope: 'all',
    },
    {
      id: IDS.asgnSql,
      title: 'Relational Schema & Query Plan Audit',
      description:
        'Export EXPLAIN ANALYZE outputs for three reporting queries alongside your normalized ER diagram. Include migration scripts and benchmark comparisons inside a single ZIP archive on OneDrive.',
      dueDate: daysFromNow(9),
      url: 'https://onedrive.live.com/?id=joineazy-cs401-sql-audit',
      scope: 'all',
    },
    {
      id: IDS.asgnReview,
      title: 'Mid-Term Prototype Peer Critique',
      description:
        'Targeted milestone review for selected project studios. Upload annotated interface walkthroughs and usability findings for your assigned sprint prototype.',
      dueDate: daysFromNow(2),
      url: 'https://onedrive.live.com/?id=joineazy-cs401-meridian-critique',
      scope: 'groups',
    },
    {
      id: IDS.asgnEthics,
      title: 'Security Threat Model & OWASP Checklist',
      description:
        'Document authentication boundaries, JWT expiry handling, SQL parameterization checks, and rate-limiting thresholds in your OneDrive security workbook.',
      dueDate: daysFromNow(-2),
      url: 'https://onedrive.live.com/?id=joineazy-cs401-threat-model',
      scope: 'all',
    },
  ];

  for (const a of assignments) {
    await pool.query(
      `INSERT INTO assignments (id, title, description, due_date, onedrive_url, target_scope, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (id) DO NOTHING`,
      [a.id, a.title, a.description, a.dueDate, a.url, a.scope, IDS.admin]
    );
  }

  // Target the peer critique specifically to Meridian Studio and Vertex Lab.
  await pool.query(
    `INSERT INTO assignment_target_groups (assignment_id, group_id)
     VALUES ($1, $2), ($1, $3)
     ON CONFLICT (assignment_id, group_id) DO NOTHING`,
    [IDS.asgnReview, IDS.groupMeridian, IDS.groupVertex]
  );

  // Seed a realistic mix of confirmed, step-1 verified, and pending submissions.
  const submissions = [
    {
      assignmentId: IDS.asgnEthics,
      studentId: IDS.aarav,
      groupId: IDS.groupMeridian,
      status: 'confirmed',
      confirmed: true,
      note: 'Uploaded threat-model-v2.pdf to Meridian folder.',
    },
    {
      assignmentId: IDS.asgnEthics,
      studentId: IDS.priya,
      groupId: IDS.groupMeridian,
      status: 'confirmed',
      confirmed: true,
      note: 'Reviewed OWASP checklist and verified upload.',
    },
    {
      assignmentId: IDS.asgnEthics,
      studentId: IDS.meera,
      groupId: IDS.groupVertex,
      status: 'confirmed',
      confirmed: true,
      note: 'Vertex final security workbook uploaded.',
    },
    {
      assignmentId: IDS.asgnSystem,
      studentId: IDS.aarav,
      groupId: IDS.groupMeridian,
      status: 'confirmed',
      confirmed: true,
      note: 'Meridian architecture dossier v1.4 uploaded.',
    },
    {
      assignmentId: IDS.asgnSystem,
      studentId: IDS.priya,
      groupId: IDS.groupMeridian,
      status: 'step_one_verified',
      confirmed: false,
      note: 'Double-checking appendix diagram before final confirmation.',
    },
    {
      assignmentId: IDS.asgnSql,
      studentId: IDS.meera,
      groupId: IDS.groupVertex,
      status: 'confirmed',
      confirmed: true,
      note: 'EXPLAIN ANALYZE zip archive uploaded.',
    },
    {
      assignmentId: IDS.asgnSql,
      studentId: IDS.kabir,
      groupId: IDS.groupVertex,
      status: 'confirmed',
      confirmed: true,
      note: 'Added benchmark sheet to OneDrive.',
    },
    {
      assignmentId: IDS.asgnReview,
      studentId: IDS.meera,
      groupId: IDS.groupVertex,
      status: 'confirmed',
      confirmed: true,
      note: 'Usability notes deck uploaded.',
    },
  ];

  for (const s of submissions) {
    await pool.query(
      `INSERT INTO submissions (assignment_id, student_id, group_id, status, step_one_at, confirmed_at, note)
       VALUES ($1, $2, $3, $4, NOW() - INTERVAL '3 hours', $5, $6)
       ON CONFLICT (assignment_id, student_id) DO NOTHING`,
      [s.assignmentId, s.studentId, s.groupId, s.status, s.confirmed ? new Date().toISOString() : null, s.note]
    );
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  seedDatabase()
    .then(() => console.log('[seed] Demo campus data ready.'))
    .catch((err) => {
      console.error('[seed] Failed:', err);
      process.exitCode = 1;
    })
    .finally(() => closePool());
}
