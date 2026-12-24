/**
 * Legacy-compatible submissions routes delegating to the shared submissions.service.ts.
 * Keeps Round 1 paths (/initiate, /confirm, /my-progress) aligned with the Round 2 state machine.
 */
import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../config/db.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/helpers.js';
import { acknowledgeAssignment, submitAssignment } from './submissions.service.js';

const assignmentParamSchema = z.object({
  assignmentId: z.string().uuid('Invalid assignment ID.'),
});

const confirmBodySchema = z.object({
  confirmed: z.literal(true, {
    errorMap: () => ({ message: 'Confirm that you have uploaded your submission to OneDrive.' }),
  }),
  note: z.string().trim().max(400).optional().default(''),
});

export const submissionsRouter = Router();
submissionsRouter.use(requireAuth);

submissionsRouter.post(
  '/:assignmentId/initiate',
  requireRole('student'),
  validate({ params: assignmentParamSchema }),
  asyncHandler(async (req, res) => {
    const { assignmentId } = req.params as z.infer<typeof assignmentParamSchema>;
    const submission = await submitAssignment(assignmentId, req.user!);
    res.json({ submission });
  })
);

submissionsRouter.post(
  '/:assignmentId/confirm',
  requireRole('student'),
  validate({ params: assignmentParamSchema, body: confirmBodySchema }),
  asyncHandler(async (req, res) => {
    const { assignmentId } = req.params as z.infer<typeof assignmentParamSchema>;
    const { note } = req.body as z.infer<typeof confirmBodySchema>;
    const submission = await acknowledgeAssignment(assignmentId, req.user!, note);
    res.json({ submission });
  })
);

/** Student progress summary across enrolled courses. */
submissionsRouter.get(
  '/my-progress',
  requireRole('student'),
  asyncHandler(async (req, res) => {
    const studentId = req.user!.id;

    const result = await pool.query<{
      course_id: string;
      course_code: string;
      course_title: string;
      total_assignments: string;
      acknowledged_count: string;
      submitted_count: string;
      overdue_count: string;
    }>(
      `WITH student_courses AS (
         SELECT c.id, c.code, c.title
         FROM course_enrollments ce
         JOIN courses c ON c.id = ce.course_id
         WHERE ce.student_id = $1
       ),
       visible_assignments AS (
         SELECT a.id, a.course_id, a.due_date, a.submission_type,
                gm.group_id AS my_group_id
         FROM assignments a
         JOIN student_courses sc ON sc.id = a.course_id
         LEFT JOIN group_members gm
           ON gm.course_id = a.course_id AND gm.user_id = $1 AND gm.status = 'active'
         WHERE a.target_scope = 'all'
            OR (
              gm.group_id IS NOT NULL
              AND EXISTS (
                SELECT 1 FROM assignment_target_groups atg
                WHERE atg.assignment_id = a.id AND atg.group_id = gm.group_id
              )
            )
       )
       SELECT sc.id AS course_id, sc.code AS course_code, sc.title AS course_title,
              COUNT(va.id) AS total_assignments,
              COUNT(va.id) FILTER (WHERE s.status = 'acknowledged') AS acknowledged_count,
              COUNT(va.id) FILTER (WHERE s.status = 'submitted') AS submitted_count,
              COUNT(va.id) FILTER (WHERE va.due_date < NOW() AND COALESCE(s.status, 'pending') <> 'acknowledged') AS overdue_count
       FROM student_courses sc
       LEFT JOIN visible_assignments va ON va.course_id = sc.id
       LEFT JOIN submissions s
         ON s.assignment_id = va.id
        AND (
          (va.submission_type = 'individual' AND s.student_id = $1)
          OR (va.submission_type = 'group' AND va.my_group_id IS NOT NULL AND s.group_id = va.my_group_id)
        )
       GROUP BY sc.id, sc.code, sc.title
       ORDER BY sc.code ASC`,
      [studentId]
    );

    const courses = result.rows.map((r) => {
      const total = Number(r.total_assignments);
      const ack = Number(r.acknowledged_count);
      const sub = Number(r.submitted_count);
      const overdue = Number(r.overdue_count);
      return {
        courseId: r.course_id,
        code: r.course_code,
        title: r.course_title,
        totalAssignments: total,
        acknowledgedCount: ack,
        submittedCount: sub,
        pendingCount: Math.max(0, total - ack - sub),
        overdueCount: overdue,
        progressPct: total > 0 ? Math.round((ack / total) * 100) : 0,
      };
    });

    const totalAssignments = courses.reduce((sum, c) => sum + c.totalAssignments, 0);
    const totalAck = courses.reduce((sum, c) => sum + c.acknowledgedCount, 0);

    res.json({
      courses,
      summary: {
        totalAssignments,
        acknowledgedCount: totalAck,
        overallCompletionRate: totalAssignments > 0 ? Math.round((totalAck / totalAssignments) * 100) : 0,
      },
    });
  })
);
