/**
 * Professor analytics and submission tracking module (admin-only, scoped to owned courses).
 * Supports both individual and group assignments and status filters: pending | submitted | acknowledged | overdue.
 */
import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../config/db.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/helpers.js';
import type { SubmissionType } from '../submissions/submissions.service.js';

const trackingQuerySchema = z.object({
  courseId: z.string().uuid().optional(),
  assignmentId: z.string().uuid().optional(),
  groupId: z.string().uuid().optional(),
  status: z.enum(['all', 'pending', 'submitted', 'acknowledged', 'overdue']).optional().default('all'),
});

export const analyticsRouter = Router();
analyticsRouter.use(requireAuth, requireRole('admin'));

analyticsRouter.get(
  '/overview',
  asyncHandler(async (req, res) => {
    const profId = req.user!.id;

    const [totalsRes, byAssignmentRes, byGroupRes] = await Promise.all([
      pool.query<{
        total_courses: string;
        total_students: string;
        total_groups: string;
        total_assignments: string;
        ack_total: string;
        sub_total: string;
      }>(
        `SELECT
           (SELECT COUNT(*) FROM courses c WHERE c.professor_id = $1) AS total_courses,
           (SELECT COUNT(DISTINCT ce.student_id) FROM course_enrollments ce JOIN courses c ON c.id = ce.course_id WHERE c.professor_id = $1) AS total_students,
           (SELECT COUNT(*) FROM groups g JOIN courses c ON c.id = g.course_id WHERE c.professor_id = $1) AS total_groups,
           (SELECT COUNT(*) FROM assignments a JOIN courses c ON c.id = a.course_id WHERE c.professor_id = $1) AS total_assignments,
           (SELECT COUNT(*) FROM submissions s JOIN assignments a ON a.id = s.assignment_id JOIN courses c ON c.id = a.course_id WHERE c.professor_id = $1 AND s.status = 'acknowledged') AS ack_total,
           (SELECT COUNT(*) FROM submissions s JOIN assignments a ON a.id = s.assignment_id JOIN courses c ON c.id = a.course_id WHERE c.professor_id = $1 AND s.status = 'submitted') AS sub_total`,
        [profId]
      ),
      pool.query<{
        id: string;
        course_code: string;
        title: string;
        due_date: string;
        submission_type: SubmissionType;
        target_scope: 'all' | 'groups';
        expected_count: string;
        ack_count: string;
        sub_count: string;
      }>(
        `SELECT a.id, c.code AS course_code, a.title, a.due_date, a.submission_type, a.target_scope,
                CASE
                  WHEN a.submission_type = 'individual' AND a.target_scope = 'all'
                    THEN (SELECT COUNT(*) FROM course_enrollments ce WHERE ce.course_id = a.course_id)
                  WHEN a.submission_type = 'individual' AND a.target_scope = 'groups'
                    THEN (SELECT COUNT(DISTINCT gm.user_id) FROM assignment_target_groups atg JOIN group_members gm ON gm.group_id = atg.group_id AND gm.status = 'active' WHERE atg.assignment_id = a.id)
                  WHEN a.submission_type = 'group' AND a.target_scope = 'all'
                    THEN (SELECT COUNT(*) FROM groups g WHERE g.course_id = a.course_id)
                  ELSE (SELECT COUNT(*) FROM assignment_target_groups atg WHERE atg.assignment_id = a.id)
                END AS expected_count,
                (SELECT COUNT(*) FROM submissions s WHERE s.assignment_id = a.id AND s.status = 'acknowledged') AS ack_count,
                (SELECT COUNT(*) FROM submissions s WHERE s.assignment_id = a.id AND s.status = 'submitted') AS sub_count
         FROM assignments a
         JOIN courses c ON c.id = a.course_id
         WHERE c.professor_id = $1
         ORDER BY a.due_date ASC`,
        [profId]
      ),
      pool.query<{
        id: string;
        course_code: string;
        name: string;
        code: string;
        member_count: string;
        expected_count: string;
        ack_count: string;
        sub_count: string;
      }>(
        `SELECT g.id, c.code AS course_code, g.name, g.code,
                COUNT(DISTINCT gm.user_id) FILTER (WHERE gm.status = 'active') AS member_count,
                (SELECT COUNT(*) FROM assignments a WHERE a.course_id = g.course_id AND (a.target_scope = 'all' OR EXISTS (SELECT 1 FROM assignment_target_groups atg WHERE atg.assignment_id = a.id AND atg.group_id = g.id))) AS expected_count,
                (SELECT COUNT(*) FROM assignments a JOIN submissions s ON s.assignment_id = a.id AND s.status = 'acknowledged'
                 WHERE a.course_id = g.course_id AND a.submission_type = 'group' AND s.group_id = g.id) AS ack_count,
                (SELECT COUNT(*) FROM assignments a JOIN submissions s ON s.assignment_id = a.id AND s.status = 'submitted'
                 WHERE a.course_id = g.course_id AND a.submission_type = 'group' AND s.group_id = g.id) AS sub_count
         FROM groups g
         JOIN courses c ON c.id = g.course_id
         LEFT JOIN group_members gm ON gm.group_id = g.id
         WHERE c.professor_id = $1
         GROUP BY g.id, c.code
         ORDER BY c.code ASC, g.name ASC`,
        [profId]
      ),
    ]);

    const t = totalsRes.rows[0]!;
    const assignmentStats = byAssignmentRes.rows.map((r) => {
      const expected = Number(r.expected_count);
      const acknowledged = Number(r.ack_count);
      const submitted = Number(r.sub_count);
      const pending = Math.max(0, expected - acknowledged - submitted);
      return {
        id: r.id,
        courseCode: r.course_code,
        title: r.title,
        dueDate: r.due_date,
        submissionType: r.submission_type,
        targetScope: r.target_scope,
        expected,
        acknowledged,
        submitted,
        pending,
        overdue: new Date(r.due_date).getTime() < Date.now() ? Math.max(0, expected - acknowledged) : 0,
        completionRate: expected > 0 ? Math.round((acknowledged / expected) * 100) : 0,
      };
    });

    const totalExpected = assignmentStats.reduce((sum, a) => sum + a.expected, 0);
    const totalAck = assignmentStats.reduce((sum, a) => sum + a.acknowledged, 0);

    res.json({
      summary: {
        totalCourses: Number(t.total_courses),
        totalStudents: Number(t.total_students),
        totalGroups: Number(t.total_groups),
        totalAssignments: Number(t.total_assignments),
        acknowledgedSubmissions: Number(t.ack_total),
        awaitingAcknowledgement: Number(t.sub_total),
        overallCompletionRate: totalExpected > 0 ? Math.round((totalAck / totalExpected) * 100) : 0,
      },
      assignmentCompletion: assignmentStats,
      groupPerformance: byGroupRes.rows.map((g) => {
        const expected = Number(g.expected_count);
        const acknowledged = Number(g.ack_count);
        const submitted = Number(g.sub_count);
        return {
          id: g.id,
          courseCode: g.course_code,
          name: g.name,
          code: g.code,
          memberCount: Number(g.member_count),
          expected,
          acknowledged,
          submitted,
          pending: Math.max(0, expected - acknowledged - submitted),
          completionRate: expected > 0 ? Math.round((acknowledged / expected) * 100) : 0,
        };
      }),
    });
  })
);

/** Cross-course tracking scoped strictly to courses taught by the authenticated professor. */
analyticsRouter.get(
  '/tracking',
  validate({ query: trackingQuerySchema }),
  asyncHandler(async (req, res) => {
    const profId = req.user!.id;
    const { courseId, assignmentId, groupId, status } = req.query as z.infer<typeof trackingQuerySchema>;

    const conditions: string[] = [];
    const params: unknown[] = [profId];

    if (courseId) {
      params.push(courseId);
      conditions.push(`rows.course_id = $${params.length}`);
    }
    if (assignmentId) {
      params.push(assignmentId);
      conditions.push(`rows.assignment_id = $${params.length}`);
    }
    if (groupId) {
      params.push(groupId);
      conditions.push(`rows.group_id = $${params.length}`);
    }
    if (status === 'overdue') {
      conditions.push(`rows.is_overdue = TRUE`);
    } else if (status !== 'all') {
      params.push(status);
      conditions.push(`rows.computed_status = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const result = await pool.query<{
      course_id: string;
      course_code: string;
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
      computed_status: 'pending' | 'submitted' | 'acknowledged';
      submitted_by_name: string | null;
      submitted_at: string | null;
      acknowledged_by_name: string | null;
      acknowledged_at: string | null;
      note: string;
      is_overdue: boolean;
      is_late: boolean;
    }>(
      `SELECT * FROM (
         SELECT a.course_id, c.code AS course_code,
                a.id AS assignment_id, a.title AS assignment_title, a.due_date, a.submission_type,
                u.id AS student_id, u.student_id AS student_code, u.full_name AS student_name,
                u.email AS student_email, u.avatar_color,
                sg.group_id, sg.group_name, sg.group_code,
                COALESCE(s.status, 'pending') AS computed_status,
                su.full_name AS submitted_by_name, s.submitted_at,
                au.full_name AS acknowledged_by_name, s.acknowledged_at,
                COALESCE(s.note, '') AS note,
                (a.due_date < NOW() AND COALESCE(s.status, 'pending') <> 'acknowledged') AS is_overdue,
                (s.submitted_at IS NOT NULL AND s.submitted_at > a.due_date) AS is_late
         FROM assignments a
         JOIN courses c ON c.id = a.course_id
         JOIN course_enrollments ce ON ce.course_id = c.id
         JOIN users u ON u.id = ce.student_id
         LEFT JOIN LATERAL (
           SELECT g.id AS group_id, g.name AS group_name, g.code AS group_code
           FROM group_members gm
           JOIN groups g ON g.id = gm.group_id
           WHERE gm.course_id = c.id AND gm.user_id = u.id AND gm.status = 'active'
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
       ) rows
       ${whereClause}
       ORDER BY rows.course_code ASC, rows.due_date ASC, rows.assignment_title ASC, rows.student_name ASC
       LIMIT 500`,
      params
    );

    res.json({
      rows: result.rows.map((r) => ({
        courseId: r.course_id,
        courseCode: r.course_code,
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
        status: r.computed_status,
        submittedByName: r.submitted_by_name,
        submittedAt: r.submitted_at,
        acknowledgedByName: r.acknowledged_by_name,
        acknowledgedAt: r.acknowledged_at,
        note: r.note,
        isOverdue: r.is_overdue,
        isLate: r.is_late,
      })),
    });
  })
);
