/**
 * Professor analytics and submission tracking module (admin-only).
 * Aggregates summary counts, chart-ready assignment completion series,
 * group-wise completion performance, and student-wise confirmation rows.
 */
import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../config/db.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/helpers.js';

const trackingQuerySchema = z.object({
  assignmentId: z.string().uuid().optional(),
  groupId: z.string().uuid().optional(),
  status: z.enum(['all', 'confirmed', 'step_one_verified', 'pending']).optional().default('all'),
});

export const analyticsRouter = Router();
analyticsRouter.use(requireAuth, requireRole('admin'));

analyticsRouter.get(
  '/overview',
  asyncHandler(async (_req, res) => {
    const [totalsRes, byAssignmentRes, byGroupRes] = await Promise.all([
      pool.query<{
        total_students: string;
        total_groups: string;
        total_assignments: string;
        confirmed_total: string;
        step_one_total: string;
      }>(`
        SELECT
          (SELECT COUNT(*) FROM users WHERE role = 'student') AS total_students,
          (SELECT COUNT(*) FROM groups) AS total_groups,
          (SELECT COUNT(*) FROM assignments) AS total_assignments,
          (SELECT COUNT(*) FROM submissions WHERE status = 'confirmed') AS confirmed_total,
          (SELECT COUNT(*) FROM submissions WHERE status = 'step_one_verified') AS step_one_total
      `),
      pool.query<{
        id: string;
        title: string;
        due_date: string;
        target_scope: 'all' | 'groups';
        expected_count: string;
        confirmed_count: string;
        step_one_count: string;
      }>(`
        SELECT a.id, a.title, a.due_date, a.target_scope,
               CASE
                 WHEN a.target_scope = 'all' THEN (SELECT COUNT(*) FROM users WHERE role = 'student')
                 ELSE (
                   SELECT COUNT(DISTINCT gm.user_id)
                   FROM assignment_target_groups atg
                   JOIN group_members gm ON gm.group_id = atg.group_id AND gm.status = 'active'
                   WHERE atg.assignment_id = a.id
                 )
               END AS expected_count,
               (SELECT COUNT(*) FROM submissions s WHERE s.assignment_id = a.id AND s.status = 'confirmed') AS confirmed_count,
               (SELECT COUNT(*) FROM submissions s WHERE s.assignment_id = a.id AND s.status = 'step_one_verified') AS step_one_count
        FROM assignments a
        ORDER BY a.due_date ASC
      `),
      pool.query<{
        id: string;
        name: string;
        code: string;
        member_count: string;
        expected_slots: string;
        confirmed_slots: string;
        step_one_slots: string;
      }>(`
        SELECT g.id, g.name, g.code,
               COUNT(DISTINCT gm.user_id) AS member_count,
               COUNT(DISTINCT gm.user_id) * (
                 SELECT COUNT(*) FROM assignments a
                 WHERE a.target_scope = 'all'
                    OR EXISTS (
                      SELECT 1 FROM assignment_target_groups atg
                      WHERE atg.assignment_id = a.id AND atg.group_id = g.id
                    )
               ) AS expected_slots,
               (
                 SELECT COUNT(*)
                 FROM submissions s
                 JOIN group_members gm2 ON gm2.user_id = s.student_id AND gm2.group_id = g.id AND gm2.status = 'active'
                 JOIN assignments a ON a.id = s.assignment_id
                 WHERE s.status = 'confirmed'
                   AND (
                     a.target_scope = 'all'
                     OR EXISTS (
                       SELECT 1 FROM assignment_target_groups atg
                       WHERE atg.assignment_id = a.id AND atg.group_id = g.id
                     )
                   )
               ) AS confirmed_slots,
               (
                 SELECT COUNT(*)
                 FROM submissions s
                 JOIN group_members gm2 ON gm2.user_id = s.student_id AND gm2.group_id = g.id AND gm2.status = 'active'
                 JOIN assignments a ON a.id = s.assignment_id
                 WHERE s.status = 'step_one_verified'
                   AND (
                     a.target_scope = 'all'
                     OR EXISTS (
                       SELECT 1 FROM assignment_target_groups atg
                       WHERE atg.assignment_id = a.id AND atg.group_id = g.id
                     )
                   )
               ) AS step_one_slots
        FROM groups g
        LEFT JOIN group_members gm ON gm.group_id = g.id AND gm.status = 'active'
        GROUP BY g.id
        ORDER BY g.name ASC
      `),
    ]);

    const t = totalsRes.rows[0]!;
    const assignmentStats = byAssignmentRes.rows.map((r) => {
      const expected = Number(r.expected_count);
      const confirmed = Number(r.confirmed_count);
      const stepOne = Number(r.step_one_count);
      const pending = Math.max(0, expected - confirmed - stepOne);
      return {
        id: r.id,
        title: r.title,
        dueDate: r.due_date,
        targetScope: r.target_scope,
        expected,
        confirmed,
        stepOne,
        pending,
        completionRate: expected > 0 ? Math.round((confirmed / expected) * 100) : 0,
      };
    });

    const totalExpected = assignmentStats.reduce((sum, a) => sum + a.expected, 0);
    const totalConfirmed = assignmentStats.reduce((sum, a) => sum + a.confirmed, 0);

    res.json({
      summary: {
        totalStudents: Number(t.total_students),
        totalGroups: Number(t.total_groups),
        totalAssignments: Number(t.total_assignments),
        confirmedSubmissions: Number(t.confirmed_total),
        awaitingFinalStep: Number(t.step_one_total),
        overallCompletionRate: totalExpected > 0 ? Math.round((totalConfirmed / totalExpected) * 100) : 0,
      },
      assignmentCompletion: assignmentStats,
      groupPerformance: byGroupRes.rows.map((g) => {
        const expected = Number(g.expected_slots);
        const confirmed = Number(g.confirmed_slots);
        const stepOne = Number(g.step_one_slots);
        return {
          id: g.id,
          name: g.name,
          code: g.code,
          memberCount: Number(g.member_count),
          expected,
          confirmed,
          stepOne,
          pending: Math.max(0, expected - confirmed - stepOne),
          completionRate: expected > 0 ? Math.round((confirmed / expected) * 100) : 0,
        };
      }),
    });
  })
);

/** Granular student-wise submission tracking filtered by assignment, group, and status. */
analyticsRouter.get(
  '/tracking',
  validate({ query: trackingQuerySchema }),
  asyncHandler(async (req, res) => {
    const { assignmentId, groupId, status } = req.query as z.infer<typeof trackingQuerySchema>;

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (assignmentId) {
      params.push(assignmentId);
      conditions.push(`rows.assignment_id = $${params.length}`);
    }
    if (groupId) {
      params.push(groupId);
      conditions.push(`rows.group_id = $${params.length}`);
    }
    if (status !== 'all') {
      params.push(status);
      conditions.push(`rows.computed_status = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const result = await pool.query<{
      assignment_id: string;
      assignment_title: string;
      due_date: string;
      student_id: string;
      student_code: string;
      student_name: string;
      student_email: string;
      avatar_color: string;
      group_id: string | null;
      group_name: string | null;
      group_code: string | null;
      computed_status: 'confirmed' | 'step_one_verified' | 'pending';
      step_one_at: string | null;
      confirmed_at: string | null;
      note: string;
    }>(
      `SELECT * FROM (
         SELECT a.id AS assignment_id,
                a.title AS assignment_title,
                a.due_date,
                u.id AS student_id,
                u.student_id AS student_code,
                u.full_name AS student_name,
                u.email AS student_email,
                u.avatar_color,
                ug.group_id,
                ug.group_name,
                ug.group_code,
                COALESCE(s.status, 'pending') AS computed_status,
                s.step_one_at,
                s.confirmed_at,
                COALESCE(s.note, '') AS note
         FROM assignments a
         JOIN users u ON u.role = 'student'
         LEFT JOIN LATERAL (
           SELECT g.id AS group_id, g.name AS group_name, g.code AS group_code
           FROM group_members gm
           JOIN groups g ON g.id = gm.group_id
           WHERE gm.user_id = u.id AND gm.status = 'active'
           ORDER BY EXISTS (
             SELECT 1 FROM assignment_target_groups atg
             WHERE atg.assignment_id = a.id AND atg.group_id = g.id
           ) DESC, gm.joined_at ASC NULLS LAST
           LIMIT 1
         ) ug ON TRUE
         LEFT JOIN submissions s ON s.assignment_id = a.id AND s.student_id = u.id
         WHERE a.target_scope = 'all'
            OR EXISTS (
              SELECT 1 FROM assignment_target_groups atg
              JOIN group_members gm ON gm.group_id = atg.group_id
              WHERE atg.assignment_id = a.id AND gm.user_id = u.id AND gm.status = 'active'
            )
       ) rows
       ${whereClause}
       ORDER BY rows.due_date ASC, rows.assignment_title ASC, rows.student_name ASC
       LIMIT 300`,
      params
    );

    res.json({
      rows: result.rows.map((r) => ({
        assignmentId: r.assignment_id,
        assignmentTitle: r.assignment_title,
        dueDate: r.due_date,
        studentId: r.student_id,
        studentCode: r.student_code,
        studentName: r.student_name,
        studentEmail: r.student_email,
        avatarColor: r.avatar_color,
        groupId: r.group_id,
        groupName: r.group_name,
        groupCode: r.group_code,
        status: r.computed_status,
        stepOneAt: r.step_one_at,
        confirmedAt: r.confirmed_at,
        note: r.note,
      })),
    });
  })
);
