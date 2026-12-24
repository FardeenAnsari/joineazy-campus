/**
 * Idempotent Round 2 seed script with realistic course-scoped campus data.
 * Safe to run multiple times and safe after upgrading a Round 1 database via migration 002.
 *
 * Fixture summary:
 *   - 2 professors: Dr. Vikram Mehta (CS401, CS408), Dr. Kavita Rao (CS412, CS420)
 *   - 4 courses across varied completion states
 *   - 12 students (CS2026-001..012), including ungrouped & unenrolled edge cases
 *   - Course-scoped groups with explicit leaders (incl. group-of-one & Aarav as non-leader in CS412)
 *   - Mix of individual & group assignments with pending, submitted, acknowledged, due-soon (<24h), and overdue states
 *
 * Demo credentials (documented in README):
 *   Professor 1 : prof.mehta@joineazy.edu  / CampusAdmin!26 (CS401, CS408)
 *   Professor 2 : prof.rao@joineazy.edu    / CampusAdmin!26 (CS412, CS420)
 *   Student     : aarav.sharma@joineazy.edu / StudentPass!26 (CS2026-001 — leader in CS401/CS408, member in CS412)
 *   Student     : priya.nair@joineazy.edu   / StudentPass!26 (CS2026-002 — member in CS401, leader in CS412)
 *   Student     : rohan.verma@joineazy.edu  / StudentPass!26 (CS2026-003 — invited in CS401 Meridian Studio)
 *   Student     : ananya.iyer@joineazy.edu  / StudentPass!26 (CS2026-006 — ungrouped in CS401)
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { pool, closePool, withTransaction } from '../config/db.js';

const __filename = fileURLToPath(import.meta.url);

// Deterministic UUIDs preserve Round 1 references across upgrades and re-seeds.
const IDS = {
  profMehta: '10000000-0000-4000-8000-000000000001',
  profRao: '10000000-0000-4000-8000-000000000010',
  aarav: '10000000-0000-4000-8000-000000000002',
  priya: '10000000-0000-4000-8000-000000000003',
  rohan: '10000000-0000-4000-8000-000000000004',
  meera: '10000000-0000-4000-8000-000000000005',
  kabir: '10000000-0000-4000-8000-000000000006',
  ananya: '10000000-0000-4000-8000-000000000007',
  dev: '10000000-0000-4000-8000-000000000011',
  isha: '10000000-0000-4000-8000-000000000012',
  vikas: '10000000-0000-4000-8000-000000000013',
  sanya: '10000000-0000-4000-8000-000000000014',
  arjun: '10000000-0000-4000-8000-000000000015',
  neha: '10000000-0000-4000-8000-000000000016',

  cs401: '40000000-0000-4000-8000-000000000001',
  cs408: '40000000-0000-4000-8000-000000000002',
  cs412: '40000000-0000-4000-8000-000000000003',
  cs420: '40000000-0000-4000-8000-000000000004',

  grpMeridian: '20000000-0000-4000-8000-000000000001',
  grpVertex: '20000000-0000-4000-8000-000000000002',
  grpPulse: '20000000-0000-4000-8000-000000000003',
  grpQuery: '20000000-0000-4000-8000-000000000004',
  grpIndex: '20000000-0000-4000-8000-000000000005',
  grpCanvas: '20000000-0000-4000-8000-000000000006',
  grpCipher: '20000000-0000-4000-8000-000000000007',
  grpSolo: '20000000-0000-4000-8000-000000000008',

  asgnSystem: '30000000-0000-4000-8000-000000000001',
  asgnSql: '30000000-0000-4000-8000-000000000002',
  asgnReview: '30000000-0000-4000-8000-000000000003',
  asgnEthics: '30000000-0000-4000-8000-000000000004',
  asgnConsensus: '30000000-0000-4000-8000-000000000011',
  asgnIndexes: '30000000-0000-4000-8000-000000000012',
  asgnTransactions: '30000000-0000-4000-8000-000000000013',
  asgnWireframes: '30000000-0000-4000-8000-000000000014',
  asgnUsability: '30000000-0000-4000-8000-000000000015',
  asgnThreatLab: '30000000-0000-4000-8000-000000000016',
  asgnAuditPack: '30000000-0000-4000-8000-000000000017',
} as const;

export async function seedDatabase(): Promise<void> {
  const adminHash = await bcrypt.hash('CampusAdmin!26', 10);
  const studentHash = await bcrypt.hash('StudentPass!26', 10);

  const users = [
    { id: IDS.profMehta, sid: null, name: 'Dr. Vikram Mehta', email: 'prof.mehta@joineazy.edu', hash: adminHash, role: 'admin', color: '#E58A3C' },
    { id: IDS.profRao, sid: null, name: 'Dr. Kavita Rao', email: 'prof.rao@joineazy.edu', hash: adminHash, role: 'admin', color: '#256F6F' },
    { id: IDS.aarav, sid: 'CS2026-001', name: 'Aarav Sharma', email: 'aarav.sharma@joineazy.edu', hash: studentHash, role: 'student', color: '#2A8C6A' },
    { id: IDS.priya, sid: 'CS2026-002', name: 'Priya Nair', email: 'priya.nair@joineazy.edu', hash: studentHash, role: 'student', color: '#2F7E7E' },
    { id: IDS.rohan, sid: 'CS2026-003', name: 'Rohan Verma', email: 'rohan.verma@joineazy.edu', hash: studentHash, role: 'student', color: '#C97B3A' },
    { id: IDS.meera, sid: 'CS2026-004', name: 'Meera Kulkarni', email: 'meera.kulkarni@joineazy.edu', hash: studentHash, role: 'student', color: '#3E6B5C' },
    { id: IDS.kabir, sid: 'CS2026-005', name: 'Kabir Das', email: 'kabir.das@joineazy.edu', hash: studentHash, role: 'student', color: '#6E7F75' },
    { id: IDS.ananya, sid: 'CS2026-006', name: 'Ananya Iyer', email: 'ananya.iyer@joineazy.edu', hash: studentHash, role: 'student', color: '#8C6239' },
    { id: IDS.dev, sid: 'CS2026-007', name: 'Dev Patel', email: 'dev.patel@joineazy.edu', hash: studentHash, role: 'student', color: '#1F7458' },
    { id: IDS.isha, sid: 'CS2026-008', name: 'Isha Deshmukh', email: 'isha.deshmukh@joineazy.edu', hash: studentHash, role: 'student', color: '#4A5A52' },
    { id: IDS.vikas, sid: 'CS2026-009', name: 'Vikas Menon', email: 'vikas.menon@joineazy.edu', hash: studentHash, role: 'student', color: '#9C4D0C' },
    { id: IDS.sanya, sid: 'CS2026-010', name: 'Sanya Gupta', email: 'sanya.gupta@joineazy.edu', hash: studentHash, role: 'student', color: '#2E6A6A' },
    { id: IDS.arjun, sid: 'CS2026-011', name: 'Arjun Reddy', email: 'arjun.reddy@joineazy.edu', hash: studentHash, role: 'student', color: '#5A7868' },
    { id: IDS.neha, sid: 'CS2026-012', name: 'Neha Joshi', email: 'neha.joshi@joineazy.edu', hash: studentHash, role: 'student', color: '#7A5F3D' },
  ];

  for (const u of users) {
    await pool.query(
      `INSERT INTO users (id, student_id, full_name, email, password_hash, role, avatar_color)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (id) DO NOTHING`,
      [u.id, u.sid, u.name, u.email, u.hash, u.role, u.color]
    );
  }

  const courses = [
    {
      id: IDS.cs401,
      code: 'CS401',
      title: 'Distributed Systems',
      description: 'Consensus protocols, replication trade-offs, API failure recovery, and fault-tolerant architecture studios.',
      professorId: IDS.profMehta,
    },
    {
      id: IDS.cs408,
      code: 'CS408',
      title: 'Database Internals',
      description: 'B-tree and partial indexing, MVCC isolation, query plan audits, and safe schema migrations on PostgreSQL.',
      professorId: IDS.profMehta,
    },
    {
      id: IDS.cs412,
      code: 'CS412',
      title: 'Human-Computer Interaction',
      description: 'Research synthesis, accessible interaction design, critique workshops, and responsive interface prototypes.',
      professorId: IDS.profRao,
    },
    {
      id: IDS.cs420,
      code: 'CS420',
      title: 'Security Engineering',
      description: 'Threat modeling, RBAC enforcement, token lifecycles, and OWASP verification labs.',
      professorId: IDS.profRao,
    },
  ];

  for (const c of courses) {
    await pool.query(
      `INSERT INTO courses (id, code, title, description, professor_id)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (id) DO NOTHING`,
      [c.id, c.code, c.title, c.description, c.professorId]
    );
  }

  // Enrollments: Aarav takes 3 courses (CS401, CS408, CS412) so CS420 cleanly demonstrates non-enrolled 403.
  const enrollments: Array<[string, string]> = [
    [IDS.cs401, IDS.aarav], [IDS.cs401, IDS.priya], [IDS.cs401, IDS.rohan],
    [IDS.cs401, IDS.meera], [IDS.cs401, IDS.kabir], [IDS.cs401, IDS.ananya],
    [IDS.cs401, IDS.dev], [IDS.cs401, IDS.isha], [IDS.cs401, IDS.vikas],

    [IDS.cs408, IDS.aarav], [IDS.cs408, IDS.sanya], [IDS.cs408, IDS.meera],
    [IDS.cs408, IDS.arjun], [IDS.cs408, IDS.neha], [IDS.cs408, IDS.priya],

    [IDS.cs412, IDS.aarav], [IDS.cs412, IDS.priya], [IDS.cs412, IDS.ananya],
    [IDS.cs412, IDS.rohan], [IDS.cs412, IDS.isha], [IDS.cs412, IDS.vikas],

    [IDS.cs420, IDS.kabir], [IDS.cs420, IDS.dev], [IDS.cs420, IDS.sanya],
    [IDS.cs420, IDS.arjun], [IDS.cs420, IDS.neha],
  ];

  for (const [courseId, studentId] of enrollments) {
    await pool.query(
      `INSERT INTO course_enrollments (course_id, student_id)
       VALUES ($1, $2)
       ON CONFLICT (course_id, student_id) DO NOTHING`,
      [courseId, studentId]
    );
  }

  // Insert each course-scoped group + its members in one transaction so the deferred leader trigger succeeds.
  const groupDefs: Array<{
    id: string;
    courseId: string;
    name: string;
    code: string;
    description: string;
    leaderId: string;
    members: Array<{ userId: string; role: 'leader' | 'member'; status: 'active' | 'invited' }>;
  }> = [
    {
      id: IDS.grpMeridian,
      courseId: IDS.cs401,
      name: 'Meridian Studio',
      code: 'GRP-MRD1',
      description: 'Systems engineering squad focusing on replication and API reliability.',
      leaderId: IDS.aarav,
      members: [
        { userId: IDS.aarav, role: 'leader', status: 'active' },
        { userId: IDS.priya, role: 'member', status: 'active' },
        { userId: IDS.rohan, role: 'member', status: 'invited' },
      ],
    },
    {
      id: IDS.grpVertex,
      courseId: IDS.cs401,
      name: 'Vertex Lab',
      code: 'GRP-VTX2',
      description: 'Architecture team covering distributed telemetry and fault recovery.',
      leaderId: IDS.meera,
      members: [
        { userId: IDS.meera, role: 'leader', status: 'active' },
        { userId: IDS.kabir, role: 'member', status: 'active' },
      ],
    },
    {
      id: IDS.grpPulse,
      courseId: IDS.cs401,
      name: 'Pulse Grid',
      code: 'GRP-PLS3',
      description: 'Consensus simulation and benchmark team.',
      leaderId: IDS.dev,
      members: [
        { userId: IDS.dev, role: 'leader', status: 'active' },
        { userId: IDS.isha, role: 'member', status: 'active' },
        { userId: IDS.vikas, role: 'member', status: 'active' },
      ],
    },
    {
      id: IDS.grpQuery,
      courseId: IDS.cs408,
      name: 'Query Craft',
      code: 'GRP-QRY4',
      description: 'Query planner and indexing study group.',
      leaderId: IDS.aarav,
      members: [
        { userId: IDS.aarav, role: 'leader', status: 'active' },
        { userId: IDS.sanya, role: 'member', status: 'active' },
      ],
    },
    {
      id: IDS.grpIndex,
      courseId: IDS.cs408,
      name: 'Index Forge',
      code: 'GRP-IDX5',
      description: 'Storage engine and migration safety crew.',
      leaderId: IDS.meera,
      members: [
        { userId: IDS.meera, role: 'leader', status: 'active' },
        { userId: IDS.arjun, role: 'member', status: 'active' },
        { userId: IDS.neha, role: 'member', status: 'active' },
      ],
    },
    {
      id: IDS.grpCanvas,
      courseId: IDS.cs412,
      name: 'Canvas Crew',
      code: 'GRP-CNV6',
      description: 'Design critique team — Priya leads, Aarav and Ananya collaborate.',
      leaderId: IDS.priya,
      members: [
        { userId: IDS.priya, role: 'leader', status: 'active' },
        { userId: IDS.aarav, role: 'member', status: 'active' },
        { userId: IDS.ananya, role: 'member', status: 'active' },
      ],
    },
    {
      id: IDS.grpCipher,
      courseId: IDS.cs420,
      name: 'Cipher Unit',
      code: 'GRP-CPH7',
      description: 'Auth boundaries and threat modeling lab pair.',
      leaderId: IDS.kabir,
      members: [
        { userId: IDS.kabir, role: 'leader', status: 'active' },
        { userId: IDS.dev, role: 'member', status: 'active' },
      ],
    },
    {
      id: IDS.grpSolo,
      courseId: IDS.cs420,
      name: 'Solo Sentinel',
      code: 'GRP-SOL8',
      description: 'Independent capstone group (group of one).',
      leaderId: IDS.sanya,
      members: [{ userId: IDS.sanya, role: 'leader', status: 'active' }],
    },
  ];

  for (const g of groupDefs) {
    await withTransaction(async (client) => {
      const existing = await client.query('SELECT id FROM groups WHERE id = $1', [g.id]);
      if (!existing.rowCount) {
        await client.query(
          `INSERT INTO groups (id, course_id, name, code, description, created_by, leader_id)
           VALUES ($1, $2, $3, $4, $5, $6, $6)`,
          [g.id, g.courseId, g.name, g.code, g.description, g.leaderId]
        );
      }
      for (const m of g.members) {
        await client.query(
          `INSERT INTO group_members (group_id, course_id, user_id, member_role, status, invited_by, joined_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (group_id, user_id) DO NOTHING`,
          [
            g.id,
            g.courseId,
            m.userId,
            m.role,
            m.status,
            g.leaderId,
            m.status === 'active' ? new Date(Date.now() - 14 * 86_400_000).toISOString() : null,
          ]
        );
      }
    });
  }

  const hoursFromNow = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();

  const assignments = [
    // CS401 — Dr. Mehta
    {
      id: IDS.asgnSystem,
      courseId: IDS.cs401,
      title: 'Distributed Systems Architecture Dossier',
      description: 'Submit a 6-page system architecture PDF detailing service boundaries, API failure recovery, PostgreSQL indexing strategy, and sequence diagrams. Upload to OneDrive before recording submission.',
      dueDate: hoursFromNow(96),
      url: 'https://onedrive.live.com/?id=joineazy-cs401-architecture-dossier',
      type: 'individual' as const,
      scope: 'all' as const,
      profId: IDS.profMehta,
    },
    {
      id: IDS.asgnSql,
      courseId: IDS.cs401,
      title: 'Relational Schema & Query Plan Audit',
      description: 'Export EXPLAIN ANALYZE outputs for three reporting queries alongside your normalized ER diagram. Include migration scripts inside a ZIP archive on OneDrive.',
      dueDate: hoursFromNow(216),
      url: 'https://onedrive.live.com/?id=joineazy-cs401-sql-audit',
      type: 'individual' as const,
      scope: 'all' as const,
      profId: IDS.profMehta,
    },
    {
      id: IDS.asgnReview,
      courseId: IDS.cs401,
      title: 'Mid-Term Prototype Peer Critique',
      description: 'Targeted milestone review for selected project studios. Upload annotated interface walkthroughs and usability findings for your sprint prototype.',
      dueDate: hoursFromNow(48),
      url: 'https://onedrive.live.com/?id=joineazy-cs401-meridian-critique',
      type: 'individual' as const,
      scope: 'groups' as const,
      profId: IDS.profMehta,
    },
    {
      id: IDS.asgnEthics,
      courseId: IDS.cs401,
      title: 'Security Threat Model & OWASP Checklist',
      description: 'Document authentication boundaries, JWT expiry handling, SQL parameterization checks, and rate-limiting thresholds in your OneDrive security workbook.',
      dueDate: hoursFromNow(-48),
      url: 'https://onedrive.live.com/?id=joineazy-cs401-threat-model',
      type: 'individual' as const,
      scope: 'all' as const,
      profId: IDS.profMehta,
    },
    {
      id: IDS.asgnConsensus,
      courseId: IDS.cs401,
      title: 'Raft Leader Election Lab Report',
      description: 'Group deliverable: capture partition-recovery traces across a 5-node cluster and summarize failover latencies. Any member marks submitted; only the group leader acknowledges.',
      dueDate: hoursFromNow(18),
      url: 'https://onedrive.live.com/?id=joineazy-cs401-raft-lab',
      type: 'group' as const,
      scope: 'all' as const,
      profId: IDS.profMehta,
    },

    // CS408 — Dr. Mehta
    {
      id: IDS.asgnIndexes,
      courseId: IDS.cs408,
      title: 'Partial & Composite Index Benchmark',
      description: 'Compare sequential scan vs partial unique index performance on 500k synthetic rows. Upload CSV timings and query plans to OneDrive.',
      dueDate: hoursFromNow(120),
      url: 'https://onedrive.live.com/?id=joineazy-cs408-indexes',
      type: 'individual' as const,
      scope: 'all' as const,
      profId: IDS.profMehta,
    },
    {
      id: IDS.asgnTransactions,
      courseId: IDS.cs408,
      title: 'Serializable vs Row-Locking Case Study',
      description: 'Group lab: reproduce a double-write race condition and show how SELECT ... FOR UPDATE prevents duplicate state transitions.',
      dueDate: hoursFromNow(72),
      url: 'https://onedrive.live.com/?id=joineazy-cs408-tx-study',
      type: 'group' as const,
      scope: 'all' as const,
      profId: IDS.profMehta,
    },

    // CS412 — Dr. Rao
    {
      id: IDS.asgnWireframes,
      courseId: IDS.cs412,
      title: 'Accessibility Audit & Keyboard Map',
      description: 'Audit one campus workflow at 360px and 200% zoom. Document focus order, contrast ratios, and screen-reader labels.',
      dueDate: hoursFromNow(140),
      url: 'https://onedrive.live.com/?id=joineazy-cs412-a11y',
      type: 'individual' as const,
      scope: 'all' as const,
      profId: IDS.profRao,
    },
    {
      id: IDS.asgnUsability,
      courseId: IDS.cs412,
      title: 'Studio Prototype Usability Synthesis',
      description: 'Group report synthesizing five moderated test sessions. One team member submits after uploading the deck; the studio leader acknowledges.',
      dueDate: hoursFromNow(14),
      url: 'https://onedrive.live.com/?id=joineazy-cs412-usability',
      type: 'group' as const,
      scope: 'all' as const,
      profId: IDS.profRao,
    },

    // CS420 — Dr. Rao
    {
      id: IDS.asgnThreatLab,
      courseId: IDS.cs420,
      title: 'JWT Expiry & Session Fixation Drill',
      description: 'Verify invalid tokens return 401 and document client-side redirect handling with return paths.',
      dueDate: hoursFromNow(-24),
      url: 'https://onedrive.live.com/?id=joineazy-cs420-jwt-drill',
      type: 'individual' as const,
      scope: 'all' as const,
      profId: IDS.profRao,
    },
    {
      id: IDS.asgnAuditPack,
      courseId: IDS.cs420,
      title: 'Red-Team Authorization Matrix',
      description: 'Group deliverable: test cross-course ownership and role-guard enforcement across every REST route.',
      dueDate: hoursFromNow(160),
      url: 'https://onedrive.live.com/?id=joineazy-cs420-rbac-pack',
      type: 'group' as const,
      scope: 'all' as const,
      profId: IDS.profRao,
    },
  ];

  for (const a of assignments) {
    await pool.query(
      `INSERT INTO assignments (id, course_id, title, description, due_date, onedrive_url, target_scope, submission_type, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (id) DO NOTHING`,
      [a.id, a.courseId, a.title, a.description, a.dueDate, a.url, a.scope, a.type, a.profId]
    );
  }

  await pool.query(
    `INSERT INTO assignment_target_groups (assignment_id, group_id)
     VALUES ($1, $2), ($1, $3)
     ON CONFLICT (assignment_id, group_id) DO NOTHING`,
    [IDS.asgnReview, IDS.grpMeridian, IDS.grpVertex]
  );

  // Individual submissions
  const individualSubs = [
    { assignmentId: IDS.asgnEthics, studentId: IDS.aarav, status: 'acknowledged', note: 'Uploaded threat-model-v2.pdf to Meridian folder.' },
    { assignmentId: IDS.asgnEthics, studentId: IDS.priya, status: 'acknowledged', note: 'Reviewed OWASP checklist and verified upload.' },
    { assignmentId: IDS.asgnEthics, studentId: IDS.meera, status: 'acknowledged', note: 'Vertex final security workbook uploaded.' },
    { assignmentId: IDS.asgnSystem, studentId: IDS.aarav, status: 'acknowledged', note: 'Meridian architecture dossier v1.4 uploaded.' },
    { assignmentId: IDS.asgnSystem, studentId: IDS.priya, status: 'submitted', note: 'Double-checking appendix diagram before acknowledgement.' },
    { assignmentId: IDS.asgnSql, studentId: IDS.meera, status: 'acknowledged', note: 'EXPLAIN ANALYZE zip archive uploaded.' },
    { assignmentId: IDS.asgnSql, studentId: IDS.kabir, status: 'acknowledged', note: 'Added benchmark sheet to OneDrive.' },
    { assignmentId: IDS.asgnReview, studentId: IDS.meera, status: 'acknowledged', note: 'Usability notes deck uploaded.' },
    { assignmentId: IDS.asgnIndexes, studentId: IDS.aarav, status: 'acknowledged', note: 'Partial index timings uploaded.' },
    { assignmentId: IDS.asgnIndexes, studentId: IDS.sanya, status: 'submitted', note: 'Waiting to append final chart.' },
    { assignmentId: IDS.asgnWireframes, studentId: IDS.aarav, status: 'acknowledged', note: 'Focus map and WCAG table uploaded.' },
    { assignmentId: IDS.asgnThreatLab, studentId: IDS.kabir, status: 'acknowledged', note: 'JWT drill completed on schedule.' },
  ] as const;

  for (const s of individualSubs) {
    await pool.query(
      `INSERT INTO submissions (
         assignment_id, student_id, group_id, status,
         submitted_by, submitted_at, acknowledged_by, acknowledged_at, note
       )
       VALUES ($1, $2, NULL, $3, $2, NOW() - INTERVAL '4 hours', $4, $5, $6)
       ON CONFLICT (assignment_id, student_id) WHERE student_id IS NOT NULL DO NOTHING`,
      [
        s.assignmentId,
        s.studentId,
        s.status,
        s.status === 'acknowledged' ? s.studentId : null,
        s.status === 'acknowledged' ? new Date(Date.now() - 2 * 3_600_000).toISOString() : null,
        s.note,
      ]
    );
  }

  // Group submissions (one row per group, shared across every active member).
  const groupSubs = [
    // CS401 Raft lab: Meridian submitted by Priya (waiting for Aarav!), Vertex acknowledged by Meera, Pulse still pending.
    { assignmentId: IDS.asgnConsensus, groupId: IDS.grpMeridian, submittedBy: IDS.priya, ackBy: null, status: 'submitted', note: 'Cluster traces uploaded to OneDrive.' },
    { assignmentId: IDS.asgnConsensus, groupId: IDS.grpVertex, submittedBy: IDS.kabir, ackBy: IDS.meera, status: 'acknowledged', note: 'Final Raft failover report verified.' },
    // CS408 Transactions study: Query Craft acknowledged by Aarav, Index Forge pending.
    { assignmentId: IDS.asgnTransactions, groupId: IDS.grpQuery, submittedBy: IDS.sanya, ackBy: IDS.aarav, status: 'acknowledged', note: 'Locking comparison demo uploaded.' },
    // CS412 Usability synthesis: Canvas Crew submitted by Aarav (waiting for leader Priya!).
    { assignmentId: IDS.asgnUsability, groupId: IDS.grpCanvas, submittedBy: IDS.aarav, ackBy: null, status: 'submitted', note: 'Uploaded moderated session deck.' },
    // CS420 Red-Team matrix: Solo Sentinel submitted by Sanya (ready to ack herself!).
    { assignmentId: IDS.asgnAuditPack, groupId: IDS.grpSolo, submittedBy: IDS.sanya, ackBy: null, status: 'submitted', note: 'Initial RBAC matrix uploaded.' },
  ] as const;

  for (const s of groupSubs) {
    await pool.query(
      `INSERT INTO submissions (
         assignment_id, student_id, group_id, status,
         submitted_by, submitted_at, acknowledged_by, acknowledged_at, note
       )
       VALUES ($1, NULL, $2, $3, $4, NOW() - INTERVAL '3 hours', $5, $6, $7)
       ON CONFLICT (assignment_id, group_id) WHERE group_id IS NOT NULL DO NOTHING`,
      [
        s.assignmentId,
        s.groupId,
        s.status,
        s.submittedBy,
        s.ackBy,
        s.ackBy ? new Date(Date.now() - 90 * 60_000).toISOString() : null,
        s.note,
      ]
    );
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  seedDatabase()
    .then(() => console.log('[seed] Round 2 campus data ready.'))
    .catch((err) => {
      console.error('[seed] Failed:', err);
      process.exitCode = 1;
    })
    .finally(() => closePool());
}
