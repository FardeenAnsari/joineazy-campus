/**
 * Shared submission domain service for both individual and course-scoped group assignments.
 *
 * Guarantees:
 *   - Server resolves target target (student vs active course group) from assignments.submission_type.
 *   - Group assignments require active group membership; non-leaders may submit, only leader_id may acknowledge.
 *   - Acknowledge runs in a transaction with SELECT ... FOR UPDATE, rejecting skipped submit (409 SUBMIT_REQUIRED)
 *     and staying strictly idempotent under concurrent clicks from multiple tabs.
 */
import crypto from 'node:crypto';
import { pool, withTransaction } from '../../config/db.js';
import type { AuthUser } from '../../middleware/auth.js';
import { HttpError } from '../../utils/httpError.js';

export type SubmissionType = 'individual' | 'group';
export type SubmissionRowStatus = 'submitted' | 'acknowledged';
export type ComputedStatus = 'pending' | 'submitted' | 'acknowledged';

export interface SubmissionPayload {
  assignmentId: string;
  targetType: SubmissionType;
  groupId: string | null;
  status: SubmissionRowStatus;
  submittedBy: string;
  submittedByName: string;
  submittedAt: string;
  acknowledgedBy: string | null;
  acknowledgedByName: string | null;
  acknowledgedAt: string | null;
  isLate: boolean;
  note: string;
}

export interface GroupMemberDetail {
  id: string;
  studentId: string | null;
  fullName: string;
  email: string;
  avatarColor: string;
  memberRole: 'leader' | 'member';
  status: 'invited' | 'active';
  joinedAt: string | null;
}

export interface AssignmentDetailPayload {
  id: string;
  courseId: string;
  course: {
    id: string;
    code: string;
    title: string;
    professorId: string;
    professorName: string;
  };
  title: string;
  description: string;
  dueDate: string;
  onedriveUrl: string;
  submissionType: SubmissionType;
  targetScope: 'all' | 'groups';
  targetGroups: Array<{ id: string; name: string; code: string }>;
  createdAt: string;
  updatedAt: string;
  isOverdue: boolean;
  myStatus: ComputedStatus;
  isLate: boolean;
  submission: SubmissionPayload | null;
  myGroup: {
    id: string;
    name: string;
    code: string;
    leaderId: string;
    leaderName: string;
    myRole: 'leader' | 'member';
    myJoinedAt: string | null;
    members: GroupMemberDetail[];
  } | null;
  needsGroup: boolean;
  canSubmit: boolean;
  canAcknowledge: boolean;
  waitingForLeaderName: string | null;
  joinedAfterAck: boolean;
  stats?: {
    expectedCount: number;
    acknowledgedCount: number;
    submittedCount: number;
    pendingCount: number;
    overdueCount: number;
  };
  etag: string;
}

export function computeStatusEtag(payload: {
  id: string;
  status: ComputedStatus;
  submittedAt: string | null;
  acknowledgedAt: string | null;
  leaderId: string | null;
  memberCount: number;
  updatedHint?: string | null;
}): string {
  const hash = crypto
    .createHash('sha1')
    .update(
      JSON.stringify([
        payload.id,
        payload.status,
        payload.submittedAt,
        payload.acknowledgedAt,
        payload.leaderId,
        payload.memberCount,
        payload.updatedHint ?? '',
      ])
    )
    .digest('hex')
    .slice(0, 16);
  return `"${hash}"`;
}

/** Assert a professor (admin) owns the given course; throws 404 if missing, 403 if owned by another professor. */
export async function assertProfessorOwnsCourse(professorId: string, courseId: string): Promise<void> {
  const res = await pool.query<{ professor_id: string }>('SELECT professor_id FROM courses WHERE id = $1', [
    courseId,
  ]);
  const row = res.rows[0];
  if (!row) {
    throw new HttpError(404, 'Course not found.', 'COURSE_NOT_FOUND');
  }
  if (row.professor_id !== professorId) {
    throw new HttpError(403, 'You do not teach this course.', 'NOT_COURSE_OWNER');
  }
}

/** Assert a student is enrolled in the given course in one roundtrip. */
export async function assertStudentEnrolled(studentId: string, courseId: string): Promise<void> {
  const res = await pool.query<{ is_enrolled: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM course_enrollments ce WHERE ce.course_id = c.id AND ce.student_id = $2
     ) AS is_enrolled
     FROM courses c
     WHERE c.id = $1`,
    [courseId, studentId]
  );
  const row = res.rows[0];
  if (!row) {
    throw new HttpError(404, 'Course not found.', 'COURSE_NOT_FOUND');
  }
  if (!row.is_enrolled) {
    throw new HttpError(403, 'You are not enrolled in this course.', 'NOT_ENROLLED');
  }
}

/** Fetch full assignment detail authorized for the requesting student or owning professor. */
export async function getAssignmentDetail(assignmentId: string, user: AuthUser): Promise<AssignmentDetailPayload> {
  const asgnRes = await pool.query<{
    id: string;
    course_id: string;
    course_code: string;
    course_title: string;
    professor_id: string;
    professor_name: string;
    title: string;
    description: string;
    due_date: string;
    onedrive_url: string;
    submission_type: SubmissionType;
    target_scope: 'all' | 'groups';
    created_at: string;
    updated_at: string;
    target_groups: Array<{ id: string; name: string; code: string }>;
    is_enrolled: boolean;
  }>(
    `SELECT a.id, a.course_id, c.code AS course_code, c.title AS course_title,
            c.professor_id, u.full_name AS professor_name,
            a.title, a.description, a.due_date, a.onedrive_url,
            a.submission_type, a.target_scope, a.created_at, a.updated_at,
            COALESCE(
              (SELECT json_agg(json_build_object('id', g.id, 'name', g.name, 'code', g.code) ORDER BY g.name)
               FROM assignment_target_groups atg
               JOIN groups g ON g.id = atg.group_id
               WHERE atg.assignment_id = a.id),
              '[]'::json
            ) AS target_groups,
            EXISTS (
              SELECT 1 FROM course_enrollments ce WHERE ce.course_id = a.course_id AND ce.student_id = $2
            ) AS is_enrolled
     FROM assignments a
     JOIN courses c ON c.id = a.course_id
     JOIN users u ON u.id = c.professor_id
     WHERE a.id = $1`,
    [assignmentId, user.id]
  );

  const asgn = asgnRes.rows[0];
  if (!asgn) {
    throw new HttpError(404, 'Assignment not found.', 'ASSIGNMENT_NOT_FOUND');
  }

  const isPastDue = new Date(asgn.due_date).getTime() < Date.now();

  if (user.role === 'admin') {
    if (asgn.professor_id !== user.id) {
      throw new HttpError(403, 'You do not teach this course.', 'NOT_COURSE_OWNER');
    }

    const statsRes = await pool.query<{
      expected_count: string;
      ack_count: string;
      sub_count: string;
    }>(
      `SELECT
         CASE
           WHEN $2 = 'individual' AND $3 = 'all' THEN (
             SELECT COUNT(*) FROM course_enrollments ce WHERE ce.course_id = $4
           )
           WHEN $2 = 'individual' AND $3 = 'groups' THEN (
             SELECT COUNT(DISTINCT gm.user_id)
             FROM assignment_target_groups atg
             JOIN group_members gm ON gm.group_id = atg.group_id AND gm.status = 'active'
             WHERE atg.assignment_id = $1
           )
           WHEN $2 = 'group' AND $3 = 'all' THEN (
             SELECT COUNT(*) FROM groups g WHERE g.course_id = $4
           )
           ELSE (
             SELECT COUNT(*) FROM assignment_target_groups atg WHERE atg.assignment_id = $1
           )
         END AS expected_count,
         (SELECT COUNT(*) FROM submissions s WHERE s.assignment_id = $1 AND s.status = 'acknowledged') AS ack_count,
         (SELECT COUNT(*) FROM submissions s WHERE s.assignment_id = $1 AND s.status = 'submitted') AS sub_count`,
      [asgn.id, asgn.submission_type, asgn.target_scope, asgn.course_id]
    );

    const expected = Number(statsRes.rows[0]?.expected_count ?? 0);
    const acknowledged = Number(statsRes.rows[0]?.ack_count ?? 0);
    const submitted = Number(statsRes.rows[0]?.sub_count ?? 0);
    const pending = Math.max(0, expected - acknowledged - submitted);
    const overdue = isPastDue ? Math.max(0, expected - acknowledged) : 0;

    return {
      id: asgn.id,
      courseId: asgn.course_id,
      course: {
        id: asgn.course_id,
        code: asgn.course_code,
        title: asgn.course_title,
        professorId: asgn.professor_id,
        professorName: asgn.professor_name,
      },
      title: asgn.title,
      description: asgn.description,
      dueDate: asgn.due_date,
      onedriveUrl: asgn.onedrive_url,
      submissionType: asgn.submission_type,
      targetScope: asgn.target_scope,
      targetGroups: asgn.target_groups,
      createdAt: asgn.created_at,
      updatedAt: asgn.updated_at,
      isOverdue: isPastDue,
      myStatus: 'pending',
      isLate: false,
      submission: null,
      myGroup: null,
      needsGroup: false,
      canSubmit: false,
      canAcknowledge: false,
      waitingForLeaderName: null,
      joinedAfterAck: false,
      stats: {
        expectedCount: expected,
        acknowledgedCount: acknowledged,
        submittedCount: submitted,
        pendingCount: pending,
        overdueCount: overdue,
      },
      etag: computeStatusEtag({
        id: asgn.id,
        status: 'pending',
        submittedAt: null,
        acknowledgedAt: null,
        leaderId: null,
        memberCount: expected,
        updatedHint: `${acknowledged}:${submitted}`,
      }),
    };
  }

  // Student path: verify enrollment using the flag already fetched with assignment detail.
  if (!asgn.is_enrolled) {
    throw new HttpError(403, 'You are not enrolled in this course.', 'NOT_ENROLLED');
  }

  // Load caller's active group in this course (if any).
  const groupRes = await pool.query<{
    id: string;
    name: string;
    code: string;
    leader_id: string;
    leader_name: string;
    my_role: 'leader' | 'member';
    my_joined_at: string | null;
  }>(
    `SELECT g.id, g.name, g.code, g.leader_id, lu.full_name AS leader_name,
            gm.member_role AS my_role, gm.joined_at AS my_joined_at
     FROM group_members gm
     JOIN groups g ON g.id = gm.group_id
     JOIN users lu ON lu.id = g.leader_id
     WHERE gm.course_id = $1 AND gm.user_id = $2 AND gm.status = 'active'
     LIMIT 1`,
    [asgn.course_id, user.id]
  );

  const myGroupRow = groupRes.rows[0] ?? null;

  // Enforce selected-group targeting visibility.
  if (asgn.target_scope === 'groups') {
    const targeted =
      myGroupRow && asgn.target_groups.some((tg) => tg.id === myGroupRow.id);
    if (!targeted) {
      throw new HttpError(403, 'This assignment is targeted to selected groups only.', 'FORBIDDEN');
    }
  }

  // Load group members and submission row concurrently to halve DB roundtrips.
  const needsGroup = asgn.submission_type === 'group' && !myGroupRow;
  let members: GroupMemberDetail[] = [];
  let subPayload: SubmissionPayload | null = null;

  const [mRes, subRes] = await Promise.all([
    myGroupRow
      ? pool.query<{
          id: string;
          student_id: string | null;
          full_name: string;
          email: string;
          avatar_color: string;
          member_role: 'leader' | 'member';
          status: 'invited' | 'active';
          joined_at: string | null;
        }>(
          `SELECT u.id, u.student_id, u.full_name, u.email, u.avatar_color,
                  gm.member_role, gm.status, gm.joined_at
           FROM group_members gm
           JOIN users u ON u.id = gm.user_id
           WHERE gm.group_id = $1
           ORDER BY (gm.member_role = 'leader') DESC, (gm.status = 'active') DESC, u.full_name ASC`,
          [myGroupRow.id]
        )
      : Promise.resolve(null),
    !needsGroup
      ? pool.query<{
          assignment_id: string;
          group_id: string | null;
          status: SubmissionRowStatus;
          submitted_by: string;
          submitted_by_name: string;
          submitted_at: string;
          acknowledged_by: string | null;
          acknowledged_by_name: string | null;
          acknowledged_at: string | null;
          note: string;
        }>(
          asgn.submission_type === 'group'
            ? `SELECT s.assignment_id, s.group_id, s.status,
                      s.submitted_by, su.full_name AS submitted_by_name, s.submitted_at,
                      s.acknowledged_by, au.full_name AS acknowledged_by_name, s.acknowledged_at,
                      s.note
               FROM submissions s
               JOIN users su ON su.id = s.submitted_by
               LEFT JOIN users au ON au.id = s.acknowledged_by
               WHERE s.assignment_id = $1 AND s.group_id = $2`
            : `SELECT s.assignment_id, s.group_id, s.status,
                      s.submitted_by, su.full_name AS submitted_by_name, s.submitted_at,
                      s.acknowledged_by, au.full_name AS acknowledged_by_name, s.acknowledged_at,
                      s.note
               FROM submissions s
               JOIN users su ON su.id = s.submitted_by
               LEFT JOIN users au ON au.id = s.acknowledged_by
               WHERE s.assignment_id = $1 AND s.student_id = $2`,
          [asgn.id, asgn.submission_type === 'group' ? myGroupRow!.id : user.id]
        )
      : Promise.resolve(null),
  ]);

  if (mRes) {
    members = mRes.rows.map((m) => ({
      id: m.id,
      studentId: m.student_id,
      fullName: m.full_name,
      email: m.email,
      avatarColor: m.avatar_color,
      memberRole: m.member_role,
      status: m.status,
      joinedAt: m.joined_at,
    }));
  }

  if (subRes) {
    const row = subRes.rows[0];
    if (row) {
      subPayload = {
        assignmentId: row.assignment_id,
        targetType: asgn.submission_type,
        groupId: row.group_id,
        status: row.status,
        submittedBy: row.submitted_by,
        submittedByName: row.submitted_by_name,
        submittedAt: row.submitted_at,
        acknowledgedBy: row.acknowledged_by,
        acknowledgedByName: row.acknowledged_by_name,
        acknowledgedAt: row.acknowledged_at,
        isLate: new Date(row.submitted_at).getTime() > new Date(asgn.due_date).getTime(),
        note: row.note,
      };
    }
  }

  const myStatus: ComputedStatus = subPayload?.status ?? 'pending';
  const isOverdue = isPastDue && myStatus !== 'acknowledged';
  const isLeader = myGroupRow?.leader_id === user.id;

  const canSubmit = !needsGroup && myStatus === 'pending';
  const canAcknowledge =
    !needsGroup &&
    myStatus === 'submitted' &&
    (asgn.submission_type === 'individual' || isLeader);

  const waitingForLeaderName =
    asgn.submission_type === 'group' && myGroupRow && myStatus === 'submitted' && !isLeader
      ? myGroupRow.leader_name
      : null;

  const joinedAfterAck = Boolean(
    asgn.submission_type === 'group' &&
      subPayload?.acknowledgedAt &&
      subPayload.acknowledgedBy !== user.id &&
      subPayload.submittedBy !== user.id &&
      myGroupRow?.my_joined_at &&
      new Date(myGroupRow.my_joined_at).getTime() > new Date(subPayload.acknowledgedAt).getTime()
  );

  const activeMemberCount = members.filter((m) => m.status === 'active').length;

  return {
    id: asgn.id,
    courseId: asgn.course_id,
    course: {
      id: asgn.course_id,
      code: asgn.course_code,
      title: asgn.course_title,
      professorId: asgn.professor_id,
      professorName: asgn.professor_name,
    },
    title: asgn.title,
    description: asgn.description,
    dueDate: asgn.due_date,
    onedriveUrl: asgn.onedrive_url,
    submissionType: asgn.submission_type,
    targetScope: asgn.target_scope,
    targetGroups: asgn.target_groups,
    createdAt: asgn.created_at,
    updatedAt: asgn.updated_at,
    isOverdue,
    myStatus,
    isLate: Boolean(subPayload?.isLate),
    submission: subPayload,
    myGroup: myGroupRow
      ? {
          id: myGroupRow.id,
          name: myGroupRow.name,
          code: myGroupRow.code,
          leaderId: myGroupRow.leader_id,
          leaderName: myGroupRow.leader_name,
          myRole: myGroupRow.my_role,
          myJoinedAt: myGroupRow.my_joined_at,
          members,
        }
      : null,
    needsGroup,
    canSubmit,
    canAcknowledge,
    waitingForLeaderName,
    joinedAfterAck,
    etag: computeStatusEtag({
      id: asgn.id,
      status: myStatus,
      submittedAt: subPayload?.submittedAt ?? null,
      acknowledgedAt: subPayload?.acknowledgedAt ?? null,
      leaderId: myGroupRow?.leader_id ?? null,
      memberCount: activeMemberCount,
    }),
  };
}

/** Record step 1 ("submitted") for either an individual or group assignment (server resolves target). */
export async function submitAssignment(
  assignmentId: string,
  student: AuthUser,
  note = ''
): Promise<SubmissionPayload> {
  return withTransaction(async (client) => {
    const asgnRes = await client.query<{
      id: string;
      course_id: string;
      due_date: string;
      submission_type: SubmissionType;
      target_scope: 'all' | 'groups';
    }>(
      'SELECT id, course_id, due_date, submission_type, target_scope FROM assignments WHERE id = $1',
      [assignmentId]
    );
    const asgn = asgnRes.rows[0];
    if (!asgn) {
      throw new HttpError(404, 'Assignment not found.', 'ASSIGNMENT_NOT_FOUND');
    }

    const enrolled = await client.query(
      'SELECT 1 FROM course_enrollments WHERE course_id = $1 AND student_id = $2',
      [asgn.course_id, student.id]
    );
    if (!enrolled.rowCount) {
      throw new HttpError(403, 'You are not enrolled in this course.', 'NOT_ENROLLED');
    }

    let targetGroupId: string | null = null;
    if (asgn.submission_type === 'group' || asgn.target_scope === 'groups') {
      const grpRes = await client.query<{ group_id: string }>(
        `SELECT gm.group_id
         FROM group_members gm
         WHERE gm.course_id = $1 AND gm.user_id = $2 AND gm.status = 'active'
         LIMIT 1`,
        [asgn.course_id, student.id]
      );
      targetGroupId = grpRes.rows[0]?.group_id ?? null;

      if (asgn.target_scope === 'groups') {
        if (!targetGroupId) {
          throw new HttpError(403, 'This assignment is targeted to selected groups only.', 'FORBIDDEN');
        }
        const okTarget = await client.query(
          'SELECT 1 FROM assignment_target_groups WHERE assignment_id = $1 AND group_id = $2',
          [asgn.id, targetGroupId]
        );
        if (!okTarget.rowCount) {
          throw new HttpError(403, 'This assignment is not assigned to your group.', 'FORBIDDEN');
        }
      }

      if (asgn.submission_type === 'group' && !targetGroupId) {
        throw new HttpError(
          409,
          'Join or create a group in this course before submitting this group assignment.',
          'GROUP_REQUIRED'
        );
      }

      // Lock the group row so concurrent submits/acknowledges serialize cleanly.
      if (asgn.submission_type === 'group' && targetGroupId) {
        await client.query('SELECT id FROM groups WHERE id = $1 FOR UPDATE', [targetGroupId]);
      }
    }

    const existingRes = await client.query<{
      id: string;
      status: SubmissionRowStatus;
      submitted_by: string;
      submitted_at: string;
      acknowledged_by: string | null;
      acknowledged_at: string | null;
      note: string;
      group_id: string | null;
    }>(
      asgn.submission_type === 'group'
        ? `SELECT id, status, submitted_by, submitted_at, acknowledged_by, acknowledged_at, note, group_id
           FROM submissions WHERE assignment_id = $1 AND group_id = $2 FOR UPDATE`
        : `SELECT id, status, submitted_by, submitted_at, acknowledged_by, acknowledged_at, note, group_id
           FROM submissions WHERE assignment_id = $1 AND student_id = $2 FOR UPDATE`,
      [asgn.id, asgn.submission_type === 'group' ? targetGroupId! : student.id]
    );

    const existing = existingRes.rows[0];
    let savedId = existing?.id;

    if (!existing) {
      const insertRes = await client.query<{ id: string }>(
        asgn.submission_type === 'group'
          ? `INSERT INTO submissions (assignment_id, student_id, group_id, status, submitted_by, submitted_at, note)
             VALUES ($1, NULL, $2, 'submitted', $3, NOW(), $4)
             ON CONFLICT (assignment_id, group_id) WHERE group_id IS NOT NULL
             DO UPDATE SET updated_at = submissions.updated_at
             RETURNING id`
          : `INSERT INTO submissions (assignment_id, student_id, group_id, status, submitted_by, submitted_at, note)
             VALUES ($1, $2, NULL, 'submitted', $2, NOW(), $3)
             ON CONFLICT (assignment_id, student_id) WHERE student_id IS NOT NULL
             DO UPDATE SET updated_at = submissions.updated_at
             RETURNING id`,
        asgn.submission_type === 'group' ? [asgn.id, targetGroupId!, student.id, note] : [asgn.id, student.id, note]
      );
      savedId = insertRes.rows[0]!.id;
    }

    const hydrated = await client.query<{
      assignment_id: string;
      group_id: string | null;
      status: SubmissionRowStatus;
      submitted_by: string;
      submitted_by_name: string;
      submitted_at: string;
      acknowledged_by: string | null;
      acknowledged_by_name: string | null;
      acknowledged_at: string | null;
      note: string;
    }>(
      `SELECT s.assignment_id, s.group_id, s.status,
              s.submitted_by, su.full_name AS submitted_by_name, s.submitted_at,
              s.acknowledged_by, au.full_name AS acknowledged_by_name, s.acknowledged_at,
              s.note
       FROM submissions s
       JOIN users su ON su.id = s.submitted_by
       LEFT JOIN users au ON au.id = s.acknowledged_by
       WHERE s.id = $1`,
      [savedId]
    );

    const row = hydrated.rows[0]!;
    return {
      assignmentId: row.assignment_id,
      targetType: asgn.submission_type,
      groupId: row.group_id,
      status: row.status,
      submittedBy: row.submitted_by,
      submittedByName: row.submitted_by_name,
      submittedAt: row.submitted_at,
      acknowledgedBy: row.acknowledged_by,
      acknowledgedByName: row.acknowledged_by_name,
      acknowledgedAt: row.acknowledged_at,
      isLate: new Date(row.submitted_at).getTime() > new Date(asgn.due_date).getTime(),
      note: row.note,
    };
  });
}

/**
 * Record step 2 ("acknowledged").
 * Enforces leader-only acknowledgement on group assignments, rejects missing submit with 409 SUBMIT_REQUIRED,
 * and stays idempotent and race-safe via row-level FOR UPDATE locking.
 */
export async function acknowledgeAssignment(
  assignmentId: string,
  student: AuthUser,
  note?: string
): Promise<SubmissionPayload> {
  return withTransaction(async (client) => {
    const asgnRes = await client.query<{
      id: string;
      course_id: string;
      due_date: string;
      submission_type: SubmissionType;
      target_scope: 'all' | 'groups';
    }>(
      'SELECT id, course_id, due_date, submission_type, target_scope FROM assignments WHERE id = $1',
      [assignmentId]
    );
    const asgn = asgnRes.rows[0];
    if (!asgn) {
      throw new HttpError(404, 'Assignment not found.', 'ASSIGNMENT_NOT_FOUND');
    }

    const enrolled = await client.query(
      'SELECT 1 FROM course_enrollments WHERE course_id = $1 AND student_id = $2',
      [asgn.course_id, student.id]
    );
    if (!enrolled.rowCount) {
      throw new HttpError(403, 'You are not enrolled in this course.', 'NOT_ENROLLED');
    }

    let targetGroupId: string | null = null;
    if (asgn.submission_type === 'group') {
      const grpRes = await client.query<{
        id: string;
        leader_id: string;
        leader_name: string;
      }>(
        `SELECT g.id, g.leader_id, lu.full_name AS leader_name
         FROM group_members gm
         JOIN groups g ON g.id = gm.group_id
         JOIN users lu ON lu.id = g.leader_id
         WHERE gm.course_id = $1 AND gm.user_id = $2 AND gm.status = 'active'
         LIMIT 1`,
        [asgn.course_id, student.id]
      );
      const grp = grpRes.rows[0];
      if (!grp) {
        throw new HttpError(
          409,
          'Join or create a group in this course before acknowledging this group assignment.',
          'GROUP_REQUIRED'
        );
      }

      if (asgn.target_scope === 'groups') {
        const okTarget = await client.query(
          'SELECT 1 FROM assignment_target_groups WHERE assignment_id = $1 AND group_id = $2',
          [asgn.id, grp.id]
        );
        if (!okTarget.rowCount) {
          throw new HttpError(403, 'This assignment is not assigned to your group.', 'FORBIDDEN');
        }
      }

      // Lock the group row first so concurrent leader/member requests serialize cleanly.
      const lockedGrp = await client.query<{ leader_id: string }>(
        'SELECT leader_id FROM groups WHERE id = $1 FOR UPDATE',
        [grp.id]
      );
      if (lockedGrp.rows[0]?.leader_id !== student.id) {
        throw new HttpError(
          403,
          `Only group leader ${grp.leader_name} can acknowledge this assignment.`,
          'NOT_GROUP_LEADER'
        );
      }
      targetGroupId = grp.id;
    } else if (asgn.target_scope === 'groups') {
      const okTarget = await client.query(
        `SELECT 1
         FROM assignment_target_groups atg
         JOIN group_members gm ON gm.group_id = atg.group_id AND gm.status = 'active'
         WHERE atg.assignment_id = $1 AND gm.user_id = $2`,
        [asgn.id, student.id]
      );
      if (!okTarget.rowCount) {
        throw new HttpError(403, 'This assignment is not assigned to your group.', 'FORBIDDEN');
      }
    }

    const existingRes = await client.query<{
      id: string;
      status: SubmissionRowStatus;
      note: string;
    }>(
      asgn.submission_type === 'group'
        ? 'SELECT id, status, note FROM submissions WHERE assignment_id = $1 AND group_id = $2 FOR UPDATE'
        : 'SELECT id, status, note FROM submissions WHERE assignment_id = $1 AND student_id = $2 FOR UPDATE',
      [asgn.id, asgn.submission_type === 'group' ? targetGroupId! : student.id]
    );

    const existing = existingRes.rows[0];
    if (!existing) {
      throw new HttpError(
        409,
        'Record "Submitted" after uploading to OneDrive before acknowledging.',
        'SUBMIT_REQUIRED'
      );
    }

    // Idempotent: if already acknowledged, preserve original acknowledger, timestamp, and note.
    if (existing.status !== 'acknowledged') {
      const nextNote = note !== undefined && note.length > 0 ? note : existing.note;
      await client.query(
        `UPDATE submissions
         SET status = 'acknowledged',
             acknowledged_by = $2,
             acknowledged_at = NOW(),
             note = $3,
             updated_at = NOW()
         WHERE id = $1`,
        [existing.id, student.id, nextNote]
      );
    }

    const hydrated = await client.query<{
      assignment_id: string;
      group_id: string | null;
      status: SubmissionRowStatus;
      submitted_by: string;
      submitted_by_name: string;
      submitted_at: string;
      acknowledged_by: string | null;
      acknowledged_by_name: string | null;
      acknowledged_at: string | null;
      note: string;
    }>(
      `SELECT s.assignment_id, s.group_id, s.status,
              s.submitted_by, su.full_name AS submitted_by_name, s.submitted_at,
              s.acknowledged_by, au.full_name AS acknowledged_by_name, s.acknowledged_at,
              s.note
       FROM submissions s
       JOIN users su ON su.id = s.submitted_by
       LEFT JOIN users au ON au.id = s.acknowledged_by
       WHERE s.id = $1`,
      [existing.id]
    );

    const row = hydrated.rows[0]!;
    return {
      assignmentId: row.assignment_id,
      targetType: asgn.submission_type,
      groupId: row.group_id,
      status: row.status,
      submittedBy: row.submitted_by,
      submittedByName: row.submitted_by_name,
      submittedAt: row.submitted_at,
      acknowledgedBy: row.acknowledged_by,
      acknowledgedByName: row.acknowledged_by_name,
      acknowledgedAt: row.acknowledged_at,
      isLate: new Date(row.submitted_at).getTime() > new Date(asgn.due_date).getTime(),
      note: row.note,
    };
  });
}
