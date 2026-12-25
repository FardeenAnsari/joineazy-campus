/**
 * Courses module (Version A: course-scoped groups and assignments).
 *
 * Student endpoints:
 *   GET  /api/courses                      -> enrolled courses with progress & next due
 *   GET  /api/courses/:id                  -> course detail, my group, pending invites, assignments
 *   GET  /api/courses/:id/assignments      -> course assignments with my/group status
 *   GET  /api/courses/:id/groups           -> course groups & my invites
 *   POST /api/courses/:id/groups           -> create group inside course (enrolled students)
 *   GET  /api/courses/:id/students         -> enrolled students for invite autocomplete
 *
 * Professor (admin) endpoints (strictly scoped to courses.professor_id = req.user.id):
 *   GET    /api/courses                    -> taught courses with student/assignment counts & status breakdown
 *   POST   /api/courses                    -> create course
 *   DELETE /api/courses/:id                -> delete course (cascades assignments/groups/submissions)
 *   POST   /api/courses/:id/enroll         -> enroll student by email or student ID
 *   POST   /api/courses/:id/assignments    -> create assignment inside own course
 *   GET    /api/courses/:id/tracking       -> filterable per-student view (status: pending|submitted|acknowledged|overdue)
 *   GET    /api/courses/:id/analytics      -> per-assignment & per-group analytics for the course
 */
import { Router } from 'express';
import { z } from 'zod';
import { pool, withTransaction } from '../../config/db.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { uuidParamSchema, validate } from '../../middleware/validate.js';
import { asyncHandler, escapeLikePattern, generateGroupCode, isSafeSubmissionUrl } from '../../utils/helpers.js';
import { HttpError } from '../../utils/httpError.js';
import {
  assertProfessorOwnsCourse,
  assertStudentEnrolled,
  type SubmissionType,
} from '../submissions/submissions.service.js';

const createCourseSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, 'Enter a course code.')
    .max(24)
    .transform((v) => v.toUpperCase()),
  title: z.string().trim().min(3, 'Enter a course title.').max(180),
  description: z.string().trim().max(2000).optional().default(''),
});

const enrollSchema = z.object({
  identifier: z.string().trim().min(3, 'Enter a student email or student ID.').max(255),
});

const createGroupSchema = z.object({
  name: z.string().trim().min(2, 'Group name must be at least 2 characters.').max(120),
  description: z.string().trim().max(500).optional().default(''),
});

const createCourseAssignmentSchema = z
  .object({
    title: z.string().trim().min(3, 'Title must be at least 3 characters.').max(180),
    description: z.string().trim().min(10, 'Add a brief description (at least 10 characters).').max(4000),
    dueDate: z.string().datetime({ offset: true, message: 'Provide a valid ISO due date.' }),
    onedriveUrl: z
      .string()
      .trim()
      .url('Enter a valid OneDrive submission URL.')
      .refine(isSafeSubmissionUrl, 'Link must use http:// or https://.'),
    submissionType: z.enum(['individual', 'group']).default('individual'),
    targetScope: z.enum(['all', 'groups']).default('all'),
    targetGroupIds: z.array(z.string().uuid()).optional().default([]),
  })
  .refine((data) => data.targetScope === 'all' || data.targetGroupIds.length > 0, {
    message: 'Select at least one group when targeting specific groups.',
    path: ['targetGroupIds'],
  });

const trackingQuerySchema = z.object({
  assignmentId: z.string().uuid().optional(),
  groupId: z.string().uuid().optional(),
  status: z.enum(['all', 'pending', 'submitted', 'acknowledged', 'overdue']).optional().default('all'),
});

const searchQuerySchema = z.object({
  q: z.string().trim().max(120).optional().default(''),
});

export const coursesRouter = Router();
coursesRouter.use(requireAuth);

/** Build the unified per-student tracking CTE scoped to one course. */
async function queryCourseTracking(
  courseId: string,
  filters: { assignmentId?: string; groupId?: string; status: string }
) {
  const conditions: string[] = [];
  const params: unknown[] = [courseId];

  if (filters.assignmentId) {
    params.push(filters.assignmentId);
    conditions.push(`rows.assignment_id = $${params.length}`);
  }
  if (filters.groupId) {
    params.push(filters.groupId);
    conditions.push(`rows.group_id = $${params.length}`);
  }
  if (filters.status === 'overdue') {
    conditions.push(`rows.is_overdue = TRUE`);
  } else if (filters.status !== 'all') {
    params.push(filters.status);
    conditions.push(`rows.computed_status = $${params.length}`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const baseCte = `
    WITH base AS (
      SELECT
        a.id AS assignment_id,
        a.title AS assignment_title,
        a.due_date,
        a.submission_type,
        u.id AS student_id,
        u.student_id AS student_code,
        u.full_name AS student_name,
        u.email AS student_email,
        u.avatar_color,
        sg.group_id,
        sg.group_name,
        sg.group_code,
        sg.leader_id,
        sg.joined_at,
        COALESCE(s.status, 'pending') AS computed_status,
        s.submitted_by,
        su.full_name AS submitted_by_name,
        s.submitted_at,
        s.acknowledged_by,
        au.full_name AS acknowledged_by_name,
        s.acknowledged_at,
        COALESCE(s.note, '') AS note,
        (a.due_date < NOW() AND COALESCE(s.status, 'pending') <> 'acknowledged') AS is_overdue,
        (s.submitted_at IS NOT NULL AND s.submitted_at > a.due_date) AS is_late,
        (a.submission_type = 'group' AND s.acknowledged_at IS NOT NULL AND s.acknowledged_by <> u.id AND s.submitted_by <> u.id AND sg.joined_at IS NOT NULL AND sg.joined_at > s.acknowledged_at) AS joined_after_ack
      FROM assignments a
      JOIN course_enrollments ce ON ce.course_id = a.course_id
      JOIN users u ON u.id = ce.student_id
      LEFT JOIN LATERAL (
        SELECT g.id AS group_id, g.name AS group_name, g.code AS group_code,
               g.leader_id, gm.joined_at
        FROM group_members gm
        JOIN groups g ON g.id = gm.group_id
        WHERE gm.course_id = a.course_id AND gm.user_id = u.id AND gm.status = 'active'
        LIMIT 1
      ) sg ON TRUE
      LEFT JOIN submissions s
        ON s.assignment_id = a.id
       AND (
         (a.submission_type = 'individual' AND s.student_id = u.id)
         OR (a.submission_type = 'group' AND sg.group_id IS NOT NULL AND s.group_id = sg.group_id)
       )
      LEFT JOIN users su ON su.id = s.submitted_by
      LEFT JOIN users au ON au.id = s.acknowledged_by
      WHERE a.course_id = $1
        AND (
          a.target_scope = 'all'
          OR (
            sg.group_id IS NOT NULL
            AND EXISTS (
              SELECT 1 FROM assignment_target_groups atg
              WHERE atg.assignment_id = a.id AND atg.group_id = sg.group_id
            )
          )
        )
    )
  `;

  const [rowsRes, countsRes] = await Promise.all([
    pool.query<{
      assignment_id: string;
      assignment_title: string;
      due_date: string;
      submission_type: SubmissionType;
      student_id: string;
      student_code: string;
      student_name: string;
      student_email: string;
      avatar_color: string;
      group_id: string | null;
      group_name: string | null;
      group_code: string | null;
      leader_id: string | null;
      computed_status: 'pending' | 'submitted' | 'acknowledged';
      submitted_by_name: string | null;
      submitted_at: string | null;
      acknowledged_by_name: string | null;
      acknowledged_at: string | null;
      note: string;
      is_overdue: boolean;
      is_late: boolean;
      joined_after_ack: boolean;
    }>(
      `${baseCte}
       SELECT * FROM base rows
       ${whereClause}
       ORDER BY rows.due_date ASC, rows.assignment_title ASC, rows.group_name ASC NULLS LAST, rows.student_name ASC
       LIMIT 500`,
      params
    ),
    pool.query<{
      total: string;
      acknowledged: string;
      submitted: string;
      pending: string;
      overdue: string;
    }>(
      `${baseCte}
       SELECT
         COUNT(*) AS total,
         COUNT(*) FILTER (WHERE computed_status = 'acknowledged') AS acknowledged,
         COUNT(*) FILTER (WHERE computed_status = 'submitted') AS submitted,
         COUNT(*) FILTER (WHERE computed_status = 'pending') AS pending,
         COUNT(*) FILTER (WHERE is_overdue = TRUE) AS overdue
       FROM base
       ${filters.assignmentId ? 'WHERE assignment_id = $2' : ''}`,
      filters.assignmentId ? [courseId, filters.assignmentId] : [courseId]
    ),
  ]);

  const c = countsRes.rows[0]!;
  return {
    counts: {
      total: Number(c.total),
      acknowledged: Number(c.acknowledged),
      submitted: Number(c.submitted),
      pending: Number(c.pending),
      overdue: Number(c.overdue),
    },
    rows: rowsRes.rows.map((r) => ({
      assignmentId: r.assignment_id,
      assignmentTitle: r.assignment_title,
      dueDate: r.due_date,
      submissionType: r.submission_type,
      studentId: r.student_id,
      studentCode: r.student_code,
      studentName: r.student_name,
      studentEmail: r.student_email,
      avatarColor: r.avatar_color,
      groupId: r.group_id,
      groupName: r.group_name,
      groupCode: r.group_code,
      isGroupLeader: Boolean(r.leader_id && r.leader_id === r.student_id),
      status: r.computed_status,
      submittedByName: r.submitted_by_name,
      submittedAt: r.submitted_at,
      acknowledgedByName: r.acknowledged_by_name,
      acknowledgedAt: r.acknowledged_at,
      note: r.note,
      isOverdue: r.is_overdue,
      isLate: r.is_late,
      joinedAfterAck: r.joined_after_ack,
    })),
  };
}

interface StudentCourseAssignment {
  id: string;
  courseId: string;
  title: string;
  description: string;
  dueDate: string;
  onedriveUrl: string;
  submissionType: SubmissionType;
  targetScope: 'all' | 'groups';
  targetGroups: Array<{ id: string; name: string; code: string }>;
  createdAt: string;
  myStatus: 'pending' | 'submitted' | 'acknowledged';
  isOverdue: boolean;
  isLate: boolean;
  needsGroup: boolean;
  waitingForLeaderName: string | null;
  mySubmission: {
    status: 'submitted' | 'acknowledged';
    submittedByName: string;
    submittedAt: string | null;
    acknowledgedByName: string | null;
    acknowledgedAt: string | null;
    note: string;
  } | null;
}

interface AdminCourseAssignment {
  id: string;
  courseId: string;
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
  hasSubmissions: boolean;
  stats: {
    expectedCount: number;
    acknowledgedCount: number;
    submittedCount: number;
    pendingCount: number;
    overdueCount: number;
  };
}

/** Shared course-assignments loader for student or owning professor. */
async function loadCourseAssignments(
  courseId: string,
  userId: string,
  role: 'student'
): Promise<StudentCourseAssignment[]>;
async function loadCourseAssignments(
  courseId: string,
  userId: string,
  role: 'admin'
): Promise<AdminCourseAssignment[]>;
async function loadCourseAssignments(
  courseId: string,
  userId: string,
  role: 'student' | 'admin'
): Promise<StudentCourseAssignment[] | AdminCourseAssignment[]>;
async function loadCourseAssignments(
  courseId: string,
  userId: string,
  role: 'student' | 'admin'
): Promise<StudentCourseAssignment[] | AdminCourseAssignment[]> {
  if (role === 'admin') {
    const res = await pool.query<{
      id: string;
      course_id: string;
      title: string;
      description: string;
      due_date: string;
      onedrive_url: string;
      submission_type: SubmissionType;
      target_scope: 'all' | 'groups';
      created_at: string;
      updated_at: string;
      target_groups: Array<{ id: string; name: string; code: string }>;
      expected_count: string;
      acknowledged_count: string;
      submitted_count: string;
      has_submissions: boolean;
    }>(
      `SELECT a.id, a.course_id, a.title, a.description, a.due_date, a.onedrive_url,
              a.submission_type, a.target_scope, a.created_at, a.updated_at,
              COALESCE(
                (SELECT json_agg(json_build_object('id', g.id, 'name', g.name, 'code', g.code) ORDER BY g.name)
                 FROM assignment_target_groups atg
                 JOIN groups g ON g.id = atg.group_id
                 WHERE atg.assignment_id = a.id),
                '[]'::json
              ) AS target_groups,
              CASE
                WHEN a.submission_type = 'individual' AND a.target_scope = 'all'
                  THEN (SELECT COUNT(*) FROM course_enrollments ce WHERE ce.course_id = a.course_id)
                WHEN a.submission_type = 'individual' AND a.target_scope = 'groups'
                  THEN (SELECT COUNT(DISTINCT gm.user_id)
                        FROM assignment_target_groups atg
                        JOIN group_members gm ON gm.group_id = atg.group_id AND gm.status = 'active'
                        WHERE atg.assignment_id = a.id)
                WHEN a.submission_type = 'group' AND a.target_scope = 'all'
                  THEN (SELECT COUNT(*) FROM groups g WHERE g.course_id = a.course_id)
                ELSE (SELECT COUNT(*) FROM assignment_target_groups atg WHERE atg.assignment_id = a.id)
              END AS expected_count,
              (SELECT COUNT(*) FROM submissions s WHERE s.assignment_id = a.id AND s.status = 'acknowledged') AS acknowledged_count,
              (SELECT COUNT(*) FROM submissions s WHERE s.assignment_id = a.id AND s.status = 'submitted') AS submitted_count,
              EXISTS (SELECT 1 FROM submissions s WHERE s.assignment_id = a.id) AS has_submissions
       FROM assignments a
       WHERE a.course_id = $1
       ORDER BY a.due_date ASC`,
      [courseId]
    );

    return res.rows.map((r) => {
      const expected = Number(r.expected_count);
      const acknowledged = Number(r.acknowledged_count);
      const submitted = Number(r.submitted_count);
      const isPastDue = new Date(r.due_date).getTime() < Date.now();
      return {
        id: r.id,
        courseId: r.course_id,
        title: r.title,
        description: r.description,
        dueDate: r.due_date,
        onedriveUrl: r.onedrive_url,
        submissionType: r.submission_type,
        targetScope: r.target_scope,
        targetGroups: r.target_groups,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
        isOverdue: isPastDue && acknowledged < expected,
        hasSubmissions: r.has_submissions,
        stats: {
          expectedCount: expected,
          acknowledgedCount: acknowledged,
          submittedCount: submitted,
          pendingCount: Math.max(0, expected - acknowledged - submitted),
          overdueCount: isPastDue ? Math.max(0, expected - acknowledged) : 0,
        },
      };
    });
  }

  const res = await pool.query<{
    id: string;
    course_id: string;
    title: string;
    description: string;
    due_date: string;
    onedrive_url: string;
    submission_type: SubmissionType;
    target_scope: 'all' | 'groups';
    created_at: string;
    target_groups: Array<{ id: string; name: string; code: string }>;
    my_group_id: string | null;
    my_group_name: string | null;
    my_group_leader_id: string | null;
    leader_name: string | null;
    sub_status: 'submitted' | 'acknowledged' | null;
    submitted_by_name: string | null;
    submitted_at: string | null;
    acknowledged_by_name: string | null;
    acknowledged_at: string | null;
    note: string | null;
  }>(
    `WITH my_group AS (
       SELECT g.id, g.name, g.leader_id, lu.full_name AS leader_name
       FROM group_members gm
       JOIN groups g ON g.id = gm.group_id
       JOIN users lu ON lu.id = g.leader_id
       WHERE gm.course_id = $1 AND gm.user_id = $2 AND gm.status = 'active'
       LIMIT 1
     )
     SELECT a.id, a.course_id, a.title, a.description, a.due_date, a.onedrive_url,
            a.submission_type, a.target_scope, a.created_at,
            COALESCE(
              (SELECT json_agg(json_build_object('id', g.id, 'name', g.name, 'code', g.code) ORDER BY g.name)
               FROM assignment_target_groups atg
               JOIN groups g ON g.id = atg.group_id
               WHERE atg.assignment_id = a.id),
              '[]'::json
            ) AS target_groups,
            mg.id AS my_group_id,
            mg.name AS my_group_name,
            mg.leader_id AS my_group_leader_id,
            mg.leader_name,
            s.status AS sub_status,
            su.full_name AS submitted_by_name,
            s.submitted_at,
            au.full_name AS acknowledged_by_name,
            s.acknowledged_at,
            s.note
     FROM assignments a
     LEFT JOIN my_group mg ON TRUE
     LEFT JOIN submissions s
       ON s.assignment_id = a.id
      AND (
        (a.submission_type = 'individual' AND s.student_id = $2)
        OR (a.submission_type = 'group' AND mg.id IS NOT NULL AND s.group_id = mg.id)
      )
     LEFT JOIN users su ON su.id = s.submitted_by
     LEFT JOIN users au ON au.id = s.acknowledged_by
     WHERE a.course_id = $1
       AND (
         a.target_scope = 'all'
         OR (
           mg.id IS NOT NULL
           AND EXISTS (
             SELECT 1 FROM assignment_target_groups atg
             WHERE atg.assignment_id = a.id AND atg.group_id = mg.id
           )
         )
       )
     ORDER BY a.due_date ASC`,
    [courseId, userId]
  );

  return res.rows.map((r) => {
    const status = r.sub_status ?? 'pending';
    const isPastDue = new Date(r.due_date).getTime() < Date.now();
    const isLeader = Boolean(r.my_group_leader_id && r.my_group_leader_id === userId);
    const needsGroup = r.submission_type === 'group' && !r.my_group_id;
    return {
      id: r.id,
      courseId: r.course_id,
      title: r.title,
      description: r.description,
      dueDate: r.due_date,
      onedriveUrl: r.onedrive_url,
      submissionType: r.submission_type,
      targetScope: r.target_scope,
      targetGroups: r.target_groups,
      createdAt: r.created_at,
      myStatus: status,
      isOverdue: isPastDue && status !== 'acknowledged',
      isLate: Boolean(r.submitted_at && new Date(r.submitted_at).getTime() > new Date(r.due_date).getTime()),
      needsGroup,
      waitingForLeaderName:
        r.submission_type === 'group' && status === 'submitted' && !isLeader ? r.leader_name : null,
      mySubmission: r.sub_status
        ? {
            status: r.sub_status,
            submittedByName: r.submitted_by_name ?? '',
            submittedAt: r.submitted_at,
            acknowledgedByName: r.acknowledged_by_name,
            acknowledgedAt: r.acknowledged_at,
            note: r.note ?? '',
          }
        : null,
    };
  });
}

/** List enrolled courses (student) or taught courses with analytics (professor). */
coursesRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const user = req.user!;

    if (user.role === 'admin') {
      // Single aggregated query replaces per-course queryCourseTracking N+1 (which fetched up to 500 rows/course).
      const profRes = await pool.query<{
        id: string;
        code: string;
        title: string;
        description: string;
        created_at: string;
        student_count: string;
        assignment_count: string;
        group_count: string;
        total_slots: string;
        acknowledged: string;
        submitted: string;
        pending: string;
        overdue: string;
      }>(
        `WITH course_slots AS (
           SELECT
             a.course_id,
             COALESCE(s.status, 'pending') AS computed_status,
             (a.due_date < NOW() AND COALESCE(s.status, 'pending') <> 'acknowledged') AS is_overdue
           FROM assignments a
           JOIN courses c ON c.id = a.course_id
           JOIN course_enrollments ce ON ce.course_id = a.course_id
           LEFT JOIN LATERAL (
             SELECT g.id AS group_id
             FROM group_members gm
             JOIN groups g ON g.id = gm.group_id
             WHERE gm.course_id = a.course_id AND gm.user_id = ce.student_id AND gm.status = 'active'
             LIMIT 1
           ) sg ON TRUE
           LEFT JOIN submissions s
             ON s.assignment_id = a.id
            AND (
              (a.submission_type = 'individual' AND s.student_id = ce.student_id)
              OR (a.submission_type = 'group' AND sg.group_id IS NOT NULL AND s.group_id = sg.group_id)
            )
           WHERE c.professor_id = $1
             AND (
               a.target_scope = 'all'
               OR (
                 sg.group_id IS NOT NULL
                 AND EXISTS (
                   SELECT 1 FROM assignment_target_groups atg
                   WHERE atg.assignment_id = a.id AND atg.group_id = sg.group_id
                 )
               )
             )
         ),
         slot_agg AS (
           SELECT
             course_id,
             COUNT(*) AS total_slots,
             COUNT(*) FILTER (WHERE computed_status = 'acknowledged') AS acknowledged,
             COUNT(*) FILTER (WHERE computed_status = 'submitted') AS submitted,
             COUNT(*) FILTER (WHERE computed_status = 'pending') AS pending,
             COUNT(*) FILTER (WHERE is_overdue = TRUE) AS overdue
           FROM course_slots
           GROUP BY course_id
         )
         SELECT
           c.id, c.code, c.title, c.description, c.created_at,
           (SELECT COUNT(*) FROM course_enrollments ce WHERE ce.course_id = c.id) AS student_count,
           (SELECT COUNT(*) FROM assignments a WHERE a.course_id = c.id) AS assignment_count,
           (SELECT COUNT(*) FROM groups g WHERE g.course_id = c.id) AS group_count,
           COALESCE(sa.total_slots, 0) AS total_slots,
           COALESCE(sa.acknowledged, 0) AS acknowledged,
           COALESCE(sa.submitted, 0) AS submitted,
           COALESCE(sa.pending, 0) AS pending,
           COALESCE(sa.overdue, 0) AS overdue
         FROM courses c
         LEFT JOIN slot_agg sa ON sa.course_id = c.id
         WHERE c.professor_id = $1
         ORDER BY c.code ASC`,
        [user.id]
      );

      const courses = profRes.rows.map((c) => {
        const total = Number(c.total_slots);
        const acknowledged = Number(c.acknowledged);
        const submitted = Number(c.submitted);
        const pending = Number(c.pending);
        const overdue = Number(c.overdue);
        return {
          id: c.id,
          code: c.code,
          title: c.title,
          description: c.description,
          createdAt: c.created_at,
          professorName: user.fullName,
          studentCount: Number(c.student_count),
          assignmentCount: Number(c.assignment_count),
          groupCount: Number(c.group_count),
          breakdown: { total, acknowledged, submitted, pending, overdue },
          completionRate: total > 0 ? Math.round((acknowledged / total) * 100) : 0,
        };
      });

      const overall = courses.reduce(
        (acc, c) => ({
          courses: acc.courses + 1,
          students: acc.students + c.studentCount,
          assignments: acc.assignments + c.assignmentCount,
          acknowledged: acc.acknowledged + c.breakdown.acknowledged,
          submitted: acc.submitted + c.breakdown.submitted,
          pending: acc.pending + c.breakdown.pending,
          overdue: acc.overdue + c.breakdown.overdue,
          totalSlots: acc.totalSlots + c.breakdown.total,
        }),
        { courses: 0, students: 0, assignments: 0, acknowledged: 0, submitted: 0, pending: 0, overdue: 0, totalSlots: 0 }
      );

      res.json({
        courses,
        summary: {
          ...overall,
          overallCompletionRate:
            overall.totalSlots > 0 ? Math.round((overall.acknowledged / overall.totalSlots) * 100) : 0,
        },
      });
      return;
    }

    // Student view: single CTE returning enrolled courses, group info, progress, and next due item.
    const studentRes = await pool.query<{
      id: string;
      code: string;
      title: string;
      description: string;
      professor_name: string;
      created_at: string;
      my_group_id: string | null;
      my_group_name: string | null;
      my_group_code: string | null;
      my_role: 'leader' | 'member' | null;
      pending_invites: string;
      total_assignments: string;
      acknowledged_count: string;
      submitted_count: string;
      overdue_count: string;
      next_due: {
        id: string;
        title: string;
        dueDate: string;
        submissionType: SubmissionType;
        myStatus: 'pending' | 'submitted' | 'acknowledged';
        isOverdue: boolean;
      } | null;
    }>(
      `WITH enrolled AS (
         SELECT
           c.id, c.code, c.title, c.description, u.full_name AS professor_name, c.created_at,
           mg.id AS my_group_id, mg.name AS my_group_name, mg.code AS my_group_code,
           mg.member_role AS my_role,
           (SELECT COUNT(*) FROM group_members inv
            WHERE inv.course_id = c.id AND inv.user_id = $1 AND inv.status = 'invited') AS pending_invites
         FROM course_enrollments ce
         JOIN courses c ON c.id = ce.course_id
         JOIN users u ON u.id = c.professor_id
         LEFT JOIN LATERAL (
           SELECT g.id, g.name, g.code, gm.member_role
           FROM group_members gm
           JOIN groups g ON g.id = gm.group_id
           WHERE gm.course_id = c.id AND gm.user_id = $1 AND gm.status = 'active'
           LIMIT 1
         ) mg ON TRUE
         WHERE ce.student_id = $1
       ),
       visible_assignments AS (
         SELECT
           a.course_id, a.id, a.title, a.due_date, a.submission_type,
           COALESCE(s.status, 'pending') AS my_status,
           (a.due_date < NOW() AND COALESCE(s.status, 'pending') <> 'acknowledged') AS is_overdue
         FROM assignments a
         JOIN enrolled e ON e.id = a.course_id
         LEFT JOIN submissions s
           ON s.assignment_id = a.id
          AND (
            (a.submission_type = 'individual' AND s.student_id = $1)
            OR (a.submission_type = 'group' AND e.my_group_id IS NOT NULL AND s.group_id = e.my_group_id)
          )
         WHERE a.target_scope = 'all'
            OR (
              e.my_group_id IS NOT NULL
              AND EXISTS (
                SELECT 1 FROM assignment_target_groups atg
                WHERE atg.assignment_id = a.id AND atg.group_id = e.my_group_id
              )
            )
       ),
       asgn_agg AS (
         SELECT
           course_id,
           COUNT(*) AS total_assignments,
           COUNT(*) FILTER (WHERE my_status = 'acknowledged') AS acknowledged_count,
           COUNT(*) FILTER (WHERE my_status = 'submitted') AS submitted_count,
           COUNT(*) FILTER (WHERE is_overdue = TRUE) AS overdue_count
         FROM visible_assignments
         GROUP BY course_id
       ),
       next_due_cte AS (
         SELECT DISTINCT ON (course_id)
           course_id,
           json_build_object(
             'id', id,
             'title', title,
             'dueDate', due_date,
             'submissionType', submission_type,
             'myStatus', my_status,
             'isOverdue', is_overdue
           ) AS next_due
         FROM visible_assignments
         WHERE my_status <> 'acknowledged'
         ORDER BY course_id, due_date ASC
       )
       SELECT
         e.*,
         COALESCE(aa.total_assignments, 0) AS total_assignments,
         COALESCE(aa.acknowledged_count, 0) AS acknowledged_count,
         COALESCE(aa.submitted_count, 0) AS submitted_count,
         COALESCE(aa.overdue_count, 0) AS overdue_count,
         nd.next_due
       FROM enrolled e
       LEFT JOIN asgn_agg aa ON aa.course_id = e.id
       LEFT JOIN next_due_cte nd ON nd.course_id = e.id
       ORDER BY e.code ASC`,
      [user.id]
    );

    const courses = studentRes.rows.map((c) => {
      const total = Number(c.total_assignments);
      const acknowledged = Number(c.acknowledged_count);
      const submitted = Number(c.submitted_count);
      const overdue = Number(c.overdue_count);
      const pending = Math.max(0, total - acknowledged - submitted);
      return {
        id: c.id,
        code: c.code,
        title: c.title,
        description: c.description,
        professorName: c.professor_name,
        createdAt: c.created_at,
        myGroup: c.my_group_id
          ? { id: c.my_group_id, name: c.my_group_name!, code: c.my_group_code!, myRole: c.my_role! }
          : null,
        pendingInviteCount: Number(c.pending_invites),
        totalAssignments: total,
        acknowledgedCount: acknowledged,
        submittedCount: submitted,
        pendingCount: pending,
        overdueCount: overdue,
        progressPct: total > 0 ? Math.round((acknowledged / total) * 100) : 0,
        nextDueAssignment: c.next_due,
      };
    });

    res.json({ courses });
  })
);

/** Create a new course owned by the signed-in professor. */
coursesRouter.post(
  '/',
  requireRole('admin'),
  validate({ body: createCourseSchema }),
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const { code, title, description } = req.body as z.infer<typeof createCourseSchema>;

    const result = await pool.query<{
      id: string;
      code: string;
      title: string;
      description: string;
      created_at: string;
    }>(
      `INSERT INTO courses (code, title, description, professor_id)
       VALUES ($1, $2, $3, $4)
       RETURNING id, code, title, description, created_at`,
      [code, title, description, user.id]
    );

    const row = result.rows[0]!;
    res.status(201).json({
      course: {
        id: row.id,
        code: row.code,
        title: row.title,
        description: row.description,
        professorName: user.fullName,
        createdAt: row.created_at,
        studentCount: 0,
        assignmentCount: 0,
        groupCount: 0,
      },
    });
  })
);

/** Course detail with assignments, groups, and caller context. */
coursesRouter.get(
  '/:id',
  validate({ params: uuidParamSchema }),
  asyncHandler(async (req, res) => {
    const { id: courseId } = req.params as z.infer<typeof uuidParamSchema>;
    const user = req.user!;

    const [courseRes, assignments, groupsRes] = await Promise.all([
      pool.query<{
        id: string;
        code: string;
        title: string;
        description: string;
        professor_id: string;
        professor_name: string;
        created_at: string;
        student_count: string;
        group_count: string;
        is_enrolled: boolean;
      }>(
        `SELECT c.id, c.code, c.title, c.description, c.professor_id, u.full_name AS professor_name,
                c.created_at,
                (SELECT COUNT(*) FROM course_enrollments ce WHERE ce.course_id = c.id) AS student_count,
                (SELECT COUNT(*) FROM groups g WHERE g.course_id = c.id) AS group_count,
                EXISTS (
                  SELECT 1 FROM course_enrollments ce WHERE ce.course_id = c.id AND ce.student_id = $2
                ) AS is_enrolled
         FROM courses c
         JOIN users u ON u.id = c.professor_id
         WHERE c.id = $1`,
        [courseId, user.id]
      ),
      loadCourseAssignments(courseId, user.id, user.role),
      pool.query<{
        id: string;
        name: string;
        code: string;
        description: string;
        leader_id: string;
        leader_name: string;
        active_count: string;
        invited_count: string;
        my_status: 'active' | 'invited' | null;
        my_role: 'leader' | 'member' | null;
      }>(
        `SELECT g.id, g.name, g.code, g.description, g.leader_id, lu.full_name AS leader_name,
                COUNT(gm.id) FILTER (WHERE gm.status = 'active') AS active_count,
                COUNT(gm.id) FILTER (WHERE gm.status = 'invited') AS invited_count,
                MAX(gm.status) FILTER (WHERE gm.user_id = $2) AS my_status,
                MAX(gm.member_role) FILTER (WHERE gm.user_id = $2) AS my_role
         FROM groups g
         JOIN users lu ON lu.id = g.leader_id
         LEFT JOIN group_members gm ON gm.group_id = g.id
         WHERE g.course_id = $1
         GROUP BY g.id, lu.full_name
         ORDER BY g.name ASC`,
        [courseId, user.id]
      ),
    ]);

    const c = courseRes.rows[0];
    if (!c) {
      throw new HttpError(404, 'Course not found.', 'COURSE_NOT_FOUND');
    }
    if (user.role === 'admin' && c.professor_id !== user.id) {
      throw new HttpError(403, 'You do not teach this course.', 'NOT_COURSE_OWNER');
    }
    if (user.role === 'student' && !c.is_enrolled) {
      throw new HttpError(403, 'You are not enrolled in this course.', 'NOT_ENROLLED');
    }

    const groups = groupsRes.rows.map((g) => ({
      id: g.id,
      courseId,
      name: g.name,
      code: g.code,
      description: g.description,
      leaderId: g.leader_id,
      leaderName: g.leader_name,
      activeMemberCount: Number(g.active_count),
      invitedMemberCount: Number(g.invited_count),
      myStatus: g.my_status,
      myRole: g.my_role,
    }));

    const studentAckCount =
      user.role === 'student'
        ? (assignments as Array<{ myStatus: string }>).filter((a) => a.myStatus === 'acknowledged').length
        : 0;

    res.json({
      course: {
        id: c.id,
        code: c.code,
        title: c.title,
        description: c.description,
        professorId: c.professor_id,
        professorName: c.professor_name,
        createdAt: c.created_at,
        studentCount: Number(c.student_count),
        groupCount: Number(c.group_count),
        assignmentCount: assignments.length,
        progressPct:
          user.role === 'student' && assignments.length > 0
            ? Math.round((studentAckCount / assignments.length) * 100)
            : 0,
      },
      assignments,
      groups:
        user.role === 'admin'
          ? groups
          : groups.filter((g) => g.myStatus === 'active' || g.myStatus === 'invited'),
    });
  })
);

/** Delete a course owned by the professor (cascades enrollments, groups, assignments, submissions). */
coursesRouter.delete(
  '/:id',
  requireRole('admin'),
  validate({ params: uuidParamSchema }),
  asyncHandler(async (req, res) => {
    const { id: courseId } = req.params as z.infer<typeof uuidParamSchema>;
    await assertProfessorOwnsCourse(req.user!.id, courseId);
    await pool.query('DELETE FROM courses WHERE id = $1', [courseId]);
    res.json({ deleted: true });
  })
);

/** Enroll a student into a course by email or student ID (professor owner only). */
coursesRouter.post(
  '/:id/enroll',
  requireRole('admin'),
  validate({ params: uuidParamSchema, body: enrollSchema }),
  asyncHandler(async (req, res) => {
    const { id: courseId } = req.params as z.infer<typeof uuidParamSchema>;
    await assertProfessorOwnsCourse(req.user!.id, courseId);

    const { identifier } = req.body as z.infer<typeof enrollSchema>;
    const normalized = identifier.toLowerCase();

    const studentRes = await pool.query<{
      id: string;
      student_id: string;
      full_name: string;
      email: string;
      avatar_color: string;
    }>(
      `SELECT id, student_id, full_name, email, avatar_color
       FROM users
       WHERE role = 'student' AND (lower(email) = $1 OR lower(student_id) = $1)`,
      [normalized]
    );
    const student = studentRes.rows[0];
    if (!student) {
      throw new HttpError(404, 'No student found with that email or student ID.', 'STUDENT_NOT_FOUND');
    }

    await pool.query(
      `INSERT INTO course_enrollments (course_id, student_id)
       VALUES ($1, $2)
       ON CONFLICT (course_id, student_id) DO NOTHING`,
      [courseId, student.id]
    );

    res.status(201).json({
      student: {
        id: student.id,
        studentId: student.student_id,
        fullName: student.full_name,
        email: student.email,
        avatarColor: student.avatar_color,
      },
    });
  })
);

/** Search students enrolled in a course (used inside group invite UI). */
coursesRouter.get(
  '/:id/students',
  validate({ params: uuidParamSchema, query: searchQuerySchema }),
  asyncHandler(async (req, res) => {
    const { id: courseId } = req.params as z.infer<typeof uuidParamSchema>;
    const user = req.user!;
    if (user.role === 'admin') {
      await assertProfessorOwnsCourse(user.id, courseId);
    } else {
      await assertStudentEnrolled(user.id, courseId);
    }

    const q = (req.query as z.infer<typeof searchQuerySchema>).q;
    const like = `%${escapeLikePattern(q.toLowerCase())}%`;

    const resRows = await pool.query<{
      id: string;
      student_id: string;
      full_name: string;
      email: string;
      avatar_color: string;
      group_name: string | null;
    }>(
      `SELECT u.id, u.student_id, u.full_name, u.email, u.avatar_color,
              (SELECT g.name FROM group_members gm
               JOIN groups g ON g.id = gm.group_id
               WHERE gm.course_id = $1 AND gm.user_id = u.id AND gm.status = 'active'
               LIMIT 1) AS group_name
       FROM course_enrollments ce
       JOIN users u ON u.id = ce.student_id
       WHERE ce.course_id = $1
         AND (
           $2 = '%%'
           OR lower(u.full_name) LIKE $2 ESCAPE '\\'
           OR lower(u.email) LIKE $2 ESCAPE '\\'
           OR lower(u.student_id) LIKE $2 ESCAPE '\\'
         )
       ORDER BY u.full_name ASC
       LIMIT 40`,
      [courseId, like]
    );

    res.json({
      students: resRows.rows.map((r) => ({
        id: r.id,
        studentId: r.student_id,
        fullName: r.full_name,
        email: r.email,
        avatarColor: r.avatar_color,
        groupName: r.group_name,
      })),
    });
  })
);

/** List assignments in a course. */
coursesRouter.get(
  '/:id/assignments',
  validate({ params: uuidParamSchema }),
  asyncHandler(async (req, res) => {
    const { id: courseId } = req.params as z.infer<typeof uuidParamSchema>;
    const user = req.user!;
    if (user.role === 'admin') await assertProfessorOwnsCourse(user.id, courseId);
    else await assertStudentEnrolled(user.id, courseId);

    const assignments = await loadCourseAssignments(courseId, user.id, user.role);
    res.json({ assignments });
  })
);

/** Create an assignment inside an owned course. */
coursesRouter.post(
  '/:id/assignments',
  requireRole('admin'),
  validate({ params: uuidParamSchema, body: createCourseAssignmentSchema }),
  asyncHandler(async (req, res) => {
    const { id: courseId } = req.params as z.infer<typeof uuidParamSchema>;
    const user = req.user!;
    await assertProfessorOwnsCourse(user.id, courseId);

    const body = req.body as z.infer<typeof createCourseAssignmentSchema>;
    const uniqueGroupIds = Array.from(new Set(body.targetGroupIds));

    if (body.targetScope === 'groups' && uniqueGroupIds.length > 0) {
      const valid = await pool.query<{ id: string }>(
        'SELECT id FROM groups WHERE course_id = $1 AND id = ANY($2::uuid[])',
        [courseId, uniqueGroupIds]
      );
      if (valid.rowCount !== uniqueGroupIds.length) {
        throw new HttpError(400, 'Every target group must belong to this course.', 'INVALID_TARGET_GROUP');
      }
    }

    const created = await withTransaction(async (client) => {
      const insert = await client.query<{
        id: string;
        course_id: string;
        title: string;
        description: string;
        due_date: string;
        onedrive_url: string;
        submission_type: SubmissionType;
        target_scope: 'all' | 'groups';
        created_at: string;
        updated_at: string;
      }>(
        `INSERT INTO assignments (course_id, title, description, due_date, onedrive_url, submission_type, target_scope, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id, course_id, title, description, due_date, onedrive_url, submission_type, target_scope, created_at, updated_at`,
        [
          courseId,
          body.title,
          body.description,
          body.dueDate,
          body.onedriveUrl,
          body.submissionType,
          body.targetScope,
          user.id,
        ]
      );

      const asgn = insert.rows[0]!;
      if (body.targetScope === 'groups') {
        for (const gid of uniqueGroupIds) {
          await client.query(
            'INSERT INTO assignment_target_groups (assignment_id, group_id) VALUES ($1, $2)',
            [asgn.id, gid]
          );
        }
      }
      return asgn;
    });

    res.status(201).json({
      assignment: {
        id: created.id,
        courseId: created.course_id,
        title: created.title,
        description: created.description,
        dueDate: created.due_date,
        onedriveUrl: created.onedrive_url,
        submissionType: created.submission_type,
        targetScope: created.target_scope,
        createdAt: created.created_at,
        updatedAt: created.updated_at,
      },
    });
  })
);

/** List groups inside a course (with full rosters for caller's group or professor). */
coursesRouter.get(
  '/:id/groups',
  validate({ params: uuidParamSchema }),
  asyncHandler(async (req, res) => {
    const { id: courseId } = req.params as z.infer<typeof uuidParamSchema>;
    const user = req.user!;
    if (user.role === 'admin') await assertProfessorOwnsCourse(user.id, courseId);
    else await assertStudentEnrolled(user.id, courseId);

    const groupsRes = await pool.query<{
      id: string;
      name: string;
      code: string;
      description: string;
      leader_id: string;
      leader_name: string;
      created_at: string;
      my_role: 'leader' | 'member' | null;
      my_status: 'invited' | 'active' | null;
    }>(
      `SELECT g.id, g.name, g.code, g.description, g.leader_id, lu.full_name AS leader_name,
              g.created_at,
              gm.member_role AS my_role,
              gm.status AS my_status
       FROM groups g
       JOIN users lu ON lu.id = g.leader_id
       LEFT JOIN group_members gm ON gm.group_id = g.id AND gm.user_id = $2
       WHERE g.course_id = $1
       ORDER BY (gm.status = 'invited') DESC, (gm.status = 'active') DESC, g.name ASC`,
      [courseId, user.id]
    );

    const groupIds = groupsRes.rows.map((g) => g.id);
    const membersByGroup = new Map<string, Array<{
      id: string;
      studentId: string | null;
      fullName: string;
      email: string;
      avatarColor: string;
      memberRole: 'leader' | 'member';
      status: 'invited' | 'active';
      joinedAt: string | null;
    }>>();

    if (groupIds.length > 0) {
      const mRes = await pool.query<{
        group_id: string;
        user_id: string;
        student_id: string | null;
        full_name: string;
        email: string;
        avatar_color: string;
        member_role: 'leader' | 'member';
        status: 'invited' | 'active';
        joined_at: string | null;
      }>(
        `SELECT gm.group_id, u.id AS user_id, u.student_id, u.full_name, u.email,
                u.avatar_color, gm.member_role, gm.status, gm.joined_at
         FROM group_members gm
         JOIN users u ON u.id = gm.user_id
         WHERE gm.group_id = ANY($1::uuid[])
         ORDER BY (gm.member_role = 'leader') DESC, (gm.status = 'active') DESC, u.full_name ASC`,
        [groupIds]
      );
      for (const m of mRes.rows) {
        const list = membersByGroup.get(m.group_id) ?? [];
        list.push({
          id: m.user_id,
          studentId: m.student_id,
          fullName: m.full_name,
          email: m.email,
          avatarColor: m.avatar_color,
          memberRole: m.member_role,
          status: m.status,
          joinedAt: m.joined_at,
        });
        membersByGroup.set(m.group_id, list);
      }
    }

    res.json({
      groups: groupsRes.rows.map((g) => {
        const members = membersByGroup.get(g.id) ?? [];
        return {
          id: g.id,
          courseId,
          name: g.name,
          code: g.code,
          description: g.description,
          leaderId: g.leader_id,
          leaderName: g.leader_name,
          createdAt: g.created_at,
          myRole: g.my_role ?? undefined,
          myStatus: g.my_status ?? undefined,
          activeMemberCount: members.filter((m) => m.status === 'active').length,
          invitedMemberCount: members.filter((m) => m.status === 'invited').length,
          members,
        };
      }),
    });
  })
);

/** Create a new group inside a course (enrolled student becomes active leader). */
coursesRouter.post(
  '/:id/groups',
  requireRole('student'),
  validate({ params: uuidParamSchema, body: createGroupSchema }),
  asyncHandler(async (req, res) => {
    const { id: courseId } = req.params as z.infer<typeof uuidParamSchema>;
    const user = req.user!;
    const { name, description } = req.body as z.infer<typeof createGroupSchema>;

    await assertStudentEnrolled(user.id, courseId);

    const existingActive = await pool.query(
      `SELECT 1 FROM group_members WHERE course_id = $1 AND user_id = $2 AND status = 'active'`,
      [courseId, user.id]
    );
    if (existingActive.rowCount) {
      throw new HttpError(
        409,
        'You already belong to an active group in this course.',
        'ALREADY_IN_COURSE_GROUP'
      );
    }

    const created = await withTransaction(async (client) => {
      let code = generateGroupCode();
      for (let attempt = 0; attempt < 5; attempt++) {
        const clash = await client.query('SELECT 1 FROM groups WHERE code = $1', [code]);
        if (!clash.rowCount) break;
        code = generateGroupCode();
      }

      const gRes = await client.query<{
        id: string;
        name: string;
        code: string;
        description: string;
        created_at: string;
      }>(
        `INSERT INTO groups (course_id, name, code, description, created_by, leader_id)
         VALUES ($1, $2, $3, $4, $5, $5)
         RETURNING id, name, code, description, created_at`,
        [courseId, name, code, description, user.id]
      );
      const group = gRes.rows[0]!;
      await client.query(
        `INSERT INTO group_members (group_id, course_id, user_id, member_role, status, invited_by, joined_at)
         VALUES ($1, $2, $3, 'leader', 'active', $3, NOW())`,
        [group.id, courseId, user.id]
      );
      return group;
    });

    res.status(201).json({
      group: {
        id: created.id,
        courseId,
        name: created.name,
        code: created.code,
        description: created.description,
        leaderId: user.id,
        leaderName: user.fullName,
        createdAt: created.created_at,
        myRole: 'leader',
        myStatus: 'active',
        activeMemberCount: 1,
        invitedMemberCount: 0,
        members: [
          {
            id: user.id,
            studentId: user.studentId,
            fullName: user.fullName,
            email: user.email,
            avatarColor: user.avatarColor,
            memberRole: 'leader',
            status: 'active',
            joinedAt: created.created_at,
          },
        ],
      },
    });
  })
);

/** Professor tracking table filtered by status (pending|submitted|acknowledged|overdue), group, or assignment. */
coursesRouter.get(
  '/:id/tracking',
  requireRole('admin'),
  validate({ params: uuidParamSchema, query: trackingQuerySchema }),
  asyncHandler(async (req, res) => {
    const { id: courseId } = req.params as z.infer<typeof uuidParamSchema>;
    await assertProfessorOwnsCourse(req.user!.id, courseId);
    const { assignmentId, groupId, status } = req.query as z.infer<typeof trackingQuerySchema>;
    const result = await queryCourseTracking(courseId, { assignmentId, groupId, status });
    res.json(result);
  })
);

/** Professor analytics for a single owned course. */
coursesRouter.get(
  '/:id/analytics',
  requireRole('admin'),
  validate({ params: uuidParamSchema }),
  asyncHandler(async (req, res) => {
    const { id: courseId } = req.params as z.infer<typeof uuidParamSchema>;
    await assertProfessorOwnsCourse(req.user!.id, courseId);

    const [assignments, tracking, groupsRes] = await Promise.all([
      loadCourseAssignments(courseId, req.user!.id, 'admin'),
      queryCourseTracking(courseId, { status: 'all' }),
      pool.query<{ id: string; name: string; code: string; leader_name: string; member_count: string }>(
        `SELECT g.id, g.name, g.code, lu.full_name AS leader_name,
                COUNT(gm.id) FILTER (WHERE gm.status = 'active') AS member_count
         FROM groups g
         JOIN users lu ON lu.id = g.leader_id
         LEFT JOIN group_members gm ON gm.group_id = g.id
         WHERE g.course_id = $1
         GROUP BY g.id, lu.full_name
         ORDER BY g.name ASC`,
        [courseId]
      ),
    ]);

    const groupPerformance = groupsRes.rows.map((g) => {
      const grpRows = tracking.rows.filter((r) => r.groupId === g.id);
      const expected = grpRows.length;
      const acknowledged = grpRows.filter((r) => r.status === 'acknowledged').length;
      const submitted = grpRows.filter((r) => r.status === 'submitted').length;
      const overdue = grpRows.filter((r) => r.isOverdue).length;
      return {
        id: g.id,
        name: g.name,
        code: g.code,
        leaderName: g.leader_name,
        memberCount: Number(g.member_count),
        expected,
        acknowledged,
        submitted,
        pending: Math.max(0, expected - acknowledged - submitted),
        overdue,
        completionRate: expected > 0 ? Math.round((acknowledged / expected) * 100) : 0,
      };
    });

    res.json({
      summary: {
        ...tracking.counts,
        overallCompletionRate:
          tracking.counts.total > 0
            ? Math.round((tracking.counts.acknowledged / tracking.counts.total) * 100)
            : 0,
      },
      assignmentCompletion: assignments,
      groupPerformance,
    });
  })
);
