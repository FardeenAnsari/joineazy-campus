/**
 * Submissions module implementing server-enforced two-step verification.
 *
 * State machine:
 *   (none) -> POST /:assignmentId/initiate -> step_one_verified
 *   step_one_verified -> POST /:assignmentId/confirm -> confirmed
 *
 * Calling /confirm without completing /initiate returns 409 Conflict, guaranteeing
 * the two-step workflow cannot be bypassed by raw API requests.
 */
import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../config/db.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/helpers.js';
import { HttpError } from '../../utils/httpError.js';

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

/** Verify the assignment exists and is accessible to the signed-in student; return snapshot group ID. */
async function assertStudentAssignmentAccess(studentId: string, assignmentId: string): Promise<string | null> {
  const result = await pool.query<{
    target_scope: 'all' | 'groups';
    matched_group_id: string | null;
    any_active_group_id: string | null;
  }>(
    `SELECT a.target_scope,
            (SELECT atg.group_id
             FROM assignment_target_groups atg
             JOIN group_members gm ON gm.group_id = atg.group_id
             WHERE atg.assignment_id = a.id AND gm.user_id = $1 AND gm.status = 'active'
             ORDER BY gm.joined_at ASC NULLS LAST
             LIMIT 1) AS matched_group_id,
            (SELECT gm.group_id
             FROM group_members gm
             WHERE gm.user_id = $1 AND gm.status = 'active'
             ORDER BY gm.joined_at ASC NULLS LAST
             LIMIT 1) AS any_active_group_id
     FROM assignments a
     WHERE a.id = $2`,
    [studentId, assignmentId]
  );

  const row = result.rows[0];
  if (!row) {
    throw new HttpError(404, 'Assignment not found.', 'ASSIGNMENT_NOT_FOUND');
  }
  if (row.target_scope === 'groups' && !row.matched_group_id) {
    throw new HttpError(403, 'This assignment is not assigned to your group.', 'FORBIDDEN');
  }
  return row.matched_group_id ?? row.any_active_group_id;
}

/** Step 1: Student clicks "Yes, I have submitted" to record intent before final confirmation. */
submissionsRouter.post(
  '/:assignmentId/initiate',
  requireRole('student'),
  validate({ params: assignmentParamSchema }),
  asyncHandler(async (req, res) => {
    const studentId = req.user!.id;
    const { assignmentId } = req.params as z.infer<typeof assignmentParamSchema>;
    const groupId = await assertStudentAssignmentAccess(studentId, assignmentId);

    const existing = await pool.query<{ status: string; step_one_at: string; confirmed_at: string | null; note: string }>(
      'SELECT status, step_one_at, confirmed_at, note FROM submissions WHERE assignment_id = $1 AND student_id = $2',
      [assignmentId, studentId]
    );

    if (existing.rows[0]?.status === 'confirmed') {
      res.json({
        submission: {
          assignmentId,
          status: 'confirmed',
          stepOneAt: existing.rows[0].step_one_at,
          confirmedAt: existing.rows[0].confirmed_at,
          note: existing.rows[0].note,
        },
      });
      return;
    }

    const upsert = await pool.query<{
      status: 'step_one_verified';
      step_one_at: string;
      confirmed_at: null;
      note: string;
    }>(
      `INSERT INTO submissions (assignment_id, student_id, group_id, status, step_one_at, confirmed_at, updated_at)
       VALUES ($1, $2, $3, 'step_one_verified', NOW(), NULL, NOW())
       ON CONFLICT (assignment_id, student_id)
       DO UPDATE SET group_id = COALESCE(EXCLUDED.group_id, submissions.group_id), updated_at = NOW()
       WHERE submissions.status = 'step_one_verified'
       RETURNING status, step_one_at, confirmed_at, note`,
      [assignmentId, studentId, groupId]
    );

    const row = upsert.rows[0]!;
    res.json({
      submission: {
        assignmentId,
        status: row.status,
        stepOneAt: row.step_one_at,
        confirmedAt: row.confirmed_at,
        note: row.note,
      },
    });
  })
);

/** Step 2: Final confirmation, accepted only after Step 1 has been recorded on the server. */
submissionsRouter.post(
  '/:assignmentId/confirm',
  requireRole('student'),
  validate({ params: assignmentParamSchema, body: confirmBodySchema }),
  asyncHandler(async (req, res) => {
    const studentId = req.user!.id;
    const { assignmentId } = req.params as z.infer<typeof assignmentParamSchema>;
    const { note } = req.body as z.infer<typeof confirmBodySchema>;
    const groupId = await assertStudentAssignmentAccess(studentId, assignmentId);

    const existing = await pool.query<{ status: string }>(
      'SELECT status FROM submissions WHERE assignment_id = $1 AND student_id = $2',
      [assignmentId, studentId]
    );

    if (!existing.rows[0]) {
      throw new HttpError(
        409,
        'Complete Step 1 ("Yes, I have submitted") before confirming.',
        'STEP_ONE_REQUIRED'
      );
    }

    const updated = await pool.query<{
      status: 'confirmed';
      step_one_at: string;
      confirmed_at: string;
      note: string;
    }>(
      `UPDATE submissions
       SET status = 'confirmed',
           group_id = COALESCE($3, group_id),
           confirmed_at = COALESCE(confirmed_at, NOW()),
           note = $4,
           updated_at = NOW()
       WHERE assignment_id = $1 AND student_id = $2
       RETURNING status, step_one_at, confirmed_at, note`,
      [assignmentId, studentId, groupId, note]
    );

    const row = updated.rows[0]!;
    res.json({
      submission: {
        assignmentId,
        status: row.status,
        stepOneAt: row.step_one_at,
        confirmedAt: row.confirmed_at,
        note: row.note,
      },
    });
  })
);

/** Student group progress summary across visible assignments. */
submissionsRouter.get(
  '/my-progress',
  requireRole('student'),
  asyncHandler(async (req, res) => {
    const studentId = req.user!.id;

    const myGroupRes = await pool.query<{
      id: string;
      name: string;
      code: string;
      member_count: string;
    }>(
      `SELECT g.id, g.name, g.code,
              (SELECT COUNT(*) FROM group_members m2 WHERE m2.group_id = g.id AND m2.status = 'active') AS member_count
       FROM groups g
       JOIN group_members gm ON gm.group_id = g.id
       WHERE gm.user_id = $1 AND gm.status = 'active'
       ORDER BY gm.joined_at ASC NULLS LAST
       LIMIT 1`,
      [studentId]
    );

    const primaryGroup = myGroupRes.rows[0] ?? null;
    if (!primaryGroup) {
      res.json({ group: null, members: [], summary: { totalAssignments: 0, myConfirmed: 0, groupCompletionRate: 0 } });
      return;
    }

    const assignmentsRes = await pool.query<{ id: string }>(
      `SELECT a.id FROM assignments a
       WHERE a.target_scope = 'all'
          OR EXISTS (
            SELECT 1 FROM assignment_target_groups atg
            WHERE atg.assignment_id = a.id AND atg.group_id = $1
          )`,
      [primaryGroup.id]
    );
    const assignmentIds = assignmentsRes.rows.map((a) => a.id);

    const membersRes = await pool.query<{
      id: string;
      student_id: string;
      full_name: string;
      avatar_color: string;
      member_role: 'leader' | 'member';
      confirmed_count: string;
      step_one_count: string;
    }>(
      `SELECT u.id, u.student_id, u.full_name, u.avatar_color, gm.member_role,
              COUNT(s.id) FILTER (WHERE s.status = 'confirmed' AND s.assignment_id = ANY($2::uuid[])) AS confirmed_count,
              COUNT(s.id) FILTER (WHERE s.status = 'step_one_verified' AND s.assignment_id = ANY($2::uuid[])) AS step_one_count
       FROM group_members gm
       JOIN users u ON u.id = gm.user_id
       LEFT JOIN submissions s ON s.student_id = u.id
       WHERE gm.group_id = $1 AND gm.status = 'active'
       GROUP BY u.id, gm.member_role
       ORDER BY (gm.member_role = 'leader') DESC, u.full_name ASC`,
      [primaryGroup.id, assignmentIds]
    );

    const totalAssignments = assignmentIds.length;
    const members = membersRes.rows.map((m) => ({
      id: m.id,
      studentId: m.student_id,
      fullName: m.full_name,
      avatarColor: m.avatar_color,
      memberRole: m.member_role,
      confirmedCount: Number(m.confirmed_count),
      stepOneCount: Number(m.step_one_count),
      totalAssignments,
    }));

    const totalSlots = totalAssignments * members.length;
    const totalConfirmed = members.reduce((sum, m) => sum + m.confirmedCount, 0);
    const myRow = members.find((m) => m.id === studentId);

    res.json({
      group: {
        id: primaryGroup.id,
        name: primaryGroup.name,
        code: primaryGroup.code,
        memberCount: Number(primaryGroup.member_count),
      },
      members,
      summary: {
        totalAssignments,
        myConfirmed: myRow?.confirmedCount ?? 0,
        groupCompletionRate: totalSlots > 0 ? Math.round((totalConfirmed / totalSlots) * 100) : 0,
      },
    });
  })
);
