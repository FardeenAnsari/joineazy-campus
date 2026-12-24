/**
 * Assignments module:
 *   - GET  /api/assignments                -> list across enrolled/owned courses
 *   - GET  /api/assignments/:id            -> full detail (type, my status, group, leader, canAcknowledge)
 *   - GET  /api/assignments/:id/status     -> lightweight poll payload with ETag / If-None-Match (304)
 *   - POST /api/assignments/:id/submit     -> record step 1 ("submitted")
 *   - POST /api/assignments/:id/acknowledge -> record step 2 ("acknowledged", leader-only for group)
 *   - POST /api/assignments                -> create (professor owns course)
 *   - PUT  /api/assignments/:id            -> update (locks submissionType once submissions exist)
 *   - DELETE /api/assignments/:id          -> delete (professor owns course)
 */
import { Router } from 'express';
import { z } from 'zod';
import { pool, withTransaction } from '../../config/db.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { uuidParamSchema, validate } from '../../middleware/validate.js';
import { asyncHandler, isSafeSubmissionUrl } from '../../utils/helpers.js';
import { HttpError } from '../../utils/httpError.js';
import {
  acknowledgeAssignment,
  assertProfessorOwnsCourse,
  getAssignmentDetail,
  submitAssignment,
  type SubmissionType,
} from '../submissions/submissions.service.js';

const assignmentBodySchema = z
  .object({
    courseId: z.string().uuid('Select a course.').optional(),
    title: z.string().trim().min(3, 'Title must be at least 3 characters.').max(180),
    description: z.string().trim().min(10, 'Add a brief description (at least 10 characters).').max(4000),
    dueDate: z.string().datetime({ offset: true, message: 'Provide a valid ISO due date.' }),
    onedriveUrl: z
      .string()
      .trim()
      .url('Enter a valid OneDrive submission URL.')
      .refine(isSafeSubmissionUrl, 'Link must use http:// or https://.'),
    submissionType: z.enum(['individual', 'group']).optional().default('individual'),
    targetScope: z.enum(['all', 'groups']).optional().default('all'),
    targetGroupIds: z.array(z.string().uuid()).optional().default([]),
  })
  .refine((data) => data.targetScope === 'all' || data.targetGroupIds.length > 0, {
    message: 'Select at least one group when targeting specific groups.',
    path: ['targetGroupIds'],
  });

const submitBodySchema = z
  .object({
    note: z.string().trim().max(400).optional().default(''),
  })
  .optional()
  .default({ note: '' });

const acknowledgeBodySchema = z.object({
  confirmed: z.literal(true, {
    errorMap: () => ({ message: 'Confirm the submission upload before acknowledging.' }),
  }),
  note: z.string().trim().max(400).optional(),
});

export const assignmentsRouter = Router();
assignmentsRouter.use(requireAuth);

assignmentsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const user = req.user!;

    if (user.role === 'admin') {
      const result = await pool.query<{
        id: string;
        course_id: string;
        course_code: string;
        course_title: string;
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
        ack_count: string;
        sub_count: string;
      }>(
        `SELECT a.id, a.course_id, c.code AS course_code, c.title AS course_title,
                a.title, a.description, a.due_date, a.onedrive_url, a.submission_type, a.target_scope,
                a.created_at, a.updated_at,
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
                (SELECT COUNT(*) FROM submissions s WHERE s.assignment_id = a.id AND s.status = 'acknowledged') AS ack_count,
                (SELECT COUNT(*) FROM submissions s WHERE s.assignment_id = a.id AND s.status = 'submitted') AS sub_count
         FROM assignments a
         JOIN courses c ON c.id = a.course_id
         WHERE c.professor_id = $1
         ORDER BY a.due_date ASC`,
        [user.id]
      );

      res.json({
        assignments: result.rows.map((r) => {
          const expected = Number(r.expected_count);
          const acknowledged = Number(r.ack_count);
          const submitted = Number(r.sub_count);
          return {
            id: r.id,
            courseId: r.course_id,
            courseCode: r.course_code,
            courseTitle: r.course_title,
            title: r.title,
            description: r.description,
            dueDate: r.due_date,
            onedriveUrl: r.onedrive_url,
            submissionType: r.submission_type,
            targetScope: r.target_scope,
            targetGroups: r.target_groups,
            createdAt: r.created_at,
            updatedAt: r.updated_at,
            stats: {
              expectedCount: expected,
              acknowledgedCount: acknowledged,
              submittedCount: submitted,
              pendingCount: Math.max(0, expected - acknowledged - submitted),
              overdueCount:
                new Date(r.due_date).getTime() < Date.now() ? Math.max(0, expected - acknowledged) : 0,
            },
          };
        }),
      });
      return;
    }

    const result = await pool.query<{
      id: string;
      course_id: string;
      course_code: string;
      course_title: string;
      professor_name: string;
      title: string;
      description: string;
      due_date: string;
      onedrive_url: string;
      submission_type: SubmissionType;
      target_scope: 'all' | 'groups';
      created_at: string;
      sub_status: 'submitted' | 'acknowledged' | null;
      submitted_at: string | null;
      acknowledged_at: string | null;
      acknowledged_by_name: string | null;
    }>(
      `SELECT a.id, a.course_id, c.code AS course_code, c.title AS course_title,
              pu.full_name AS professor_name,
              a.title, a.description, a.due_date, a.onedrive_url,
              a.submission_type, a.target_scope, a.created_at,
              s.status AS sub_status, s.submitted_at, s.acknowledged_at,
              au.full_name AS acknowledged_by_name
       FROM assignments a
       JOIN courses c ON c.id = a.course_id
       JOIN course_enrollments ce ON ce.course_id = c.id AND ce.student_id = $1
       JOIN users pu ON pu.id = c.professor_id
       LEFT JOIN LATERAL (
         SELECT gm.group_id
         FROM group_members gm
         WHERE gm.course_id = c.id AND gm.user_id = $1 AND gm.status = 'active'
         LIMIT 1
       ) mg ON TRUE
       LEFT JOIN submissions s
         ON s.assignment_id = a.id
        AND (
          (a.submission_type = 'individual' AND s.student_id = $1)
          OR (a.submission_type = 'group' AND mg.group_id IS NOT NULL AND s.group_id = mg.group_id)
        )
       LEFT JOIN users au ON au.id = s.acknowledged_by
       WHERE a.target_scope = 'all'
          OR (
            mg.group_id IS NOT NULL
            AND EXISTS (
              SELECT 1 FROM assignment_target_groups atg
              WHERE atg.assignment_id = a.id AND atg.group_id = mg.group_id
            )
          )
       ORDER BY a.due_date ASC`,
      [user.id]
    );

    res.json({
      assignments: result.rows.map((r) => {
        const status = r.sub_status ?? 'pending';
        return {
          id: r.id,
          courseId: r.course_id,
          courseCode: r.course_code,
          courseTitle: r.course_title,
          professorName: r.professor_name,
          title: r.title,
          description: r.description,
          dueDate: r.due_date,
          onedriveUrl: r.onedrive_url,
          submissionType: r.submission_type,
          targetScope: r.target_scope,
          createdAt: r.created_at,
          myStatus: status,
          isOverdue: new Date(r.due_date).getTime() < Date.now() && status !== 'acknowledged',
        };
      }),
    });
  })
);

/** Full assignment detail including group roster, leader info, and server-computed permissions. */
assignmentsRouter.get(
  '/:id',
  validate({ params: uuidParamSchema }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as z.infer<typeof uuidParamSchema>;
    const detail = await getAssignmentDetail(id, req.user!);
    res.setHeader('ETag', detail.etag);
    const { etag: _etag, ...body } = detail;
    res.json(body);
  })
);

/** Lightweight polling endpoint with ETag / If-None-Match (304 Not Modified) for live relay updates. */
assignmentsRouter.get(
  '/:id/status',
  validate({ params: uuidParamSchema }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as z.infer<typeof uuidParamSchema>;
    const detail = await getAssignmentDetail(id, req.user!);
    res.setHeader('ETag', detail.etag);
    res.setHeader('Cache-Control', 'no-cache');

    const incoming = req.header('If-None-Match');
    if (incoming && incoming === detail.etag) {
      res.status(304).end();
      return;
    }

    res.json({
      id: detail.id,
      status: detail.myStatus,
      isOverdue: detail.isOverdue,
      isLate: detail.isLate,
      submittedByName: detail.submission?.submittedByName ?? null,
      submittedAt: detail.submission?.submittedAt ?? null,
      acknowledgedByName: detail.submission?.acknowledgedByName ?? null,
      acknowledgedAt: detail.submission?.acknowledgedAt ?? null,
      canSubmit: detail.canSubmit,
      canAcknowledge: detail.canAcknowledge,
      waitingForLeaderName: detail.waitingForLeaderName,
      needsGroup: detail.needsGroup,
      joinedAfterAck: detail.joinedAfterAck,
      leaderId: detail.myGroup?.leaderId ?? null,
      leaderName: detail.myGroup?.leaderName ?? null,
      members: detail.myGroup?.members ?? [],
    });
  })
);

/** Record step 1 ("submitted"); server resolves individual vs group strictly from DB. */
assignmentsRouter.post(
  '/:id/submit',
  requireRole('student'),
  validate({ params: uuidParamSchema, body: submitBodySchema }),
  asyncHandler(async (req, res) => {
    const body = (req.body ?? { note: '' }) as { note: string };
    const { id } = req.params as z.infer<typeof uuidParamSchema>;
    const submission = await submitAssignment(id, req.user!, body.note ?? '');
    res.json({ submission });
  })
);

/** Record step 2 ("acknowledged"); group leader enforced with 403 inside a FOR UPDATE txn. */
assignmentsRouter.post(
  '/:id/acknowledge',
  requireRole('student'),
  validate({ params: uuidParamSchema, body: acknowledgeBodySchema }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as z.infer<typeof uuidParamSchema>;
    const { note } = req.body as z.infer<typeof acknowledgeBodySchema>;
    const submission = await acknowledgeAssignment(id, req.user!, note);
    res.json({ submission });
  })
);

/** Create an assignment (requires courseId owned by professor). */
assignmentsRouter.post(
  '/',
  requireRole('admin'),
  validate({ body: assignmentBodySchema }),
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const body = req.body as z.infer<typeof assignmentBodySchema>;
    if (!body.courseId) {
      throw new HttpError(400, 'Select a course for this assignment.', 'COURSE_REQUIRED');
    }
    await assertProfessorOwnsCourse(user.id, body.courseId);

    const uniqueGroupIds = Array.from(new Set(body.targetGroupIds));
    if (body.targetScope === 'groups' && uniqueGroupIds.length > 0) {
      const valid = await pool.query(
        'SELECT id FROM groups WHERE course_id = $1 AND id = ANY($2::uuid[])',
        [body.courseId, uniqueGroupIds]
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
          body.courseId,
          body.title,
          body.description,
          body.dueDate,
          body.onedriveUrl,
          body.submissionType,
          body.targetScope,
          user.id,
        ]
      );

      const assignment = insert.rows[0]!;
      if (body.targetScope === 'groups') {
        for (const gid of uniqueGroupIds) {
          await client.query(
            'INSERT INTO assignment_target_groups (assignment_id, group_id) VALUES ($1, $2)',
            [assignment.id, gid]
          );
        }
      }
      return assignment;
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

/** Update assignment inside own course; blocks switching submissionType if submissions already exist. */
assignmentsRouter.put(
  '/:id',
  requireRole('admin'),
  validate({ params: uuidParamSchema, body: assignmentBodySchema }),
  asyncHandler(async (req, res) => {
    const assignmentId = req.params.id!;
    const user = req.user!;
    const body = req.body as z.infer<typeof assignmentBodySchema>;

    const updated = await withTransaction(async (client) => {
      const currentRes = await client.query<{
        id: string;
        course_id: string;
        professor_id: string;
        submission_type: SubmissionType;
        sub_count: string;
      }>(
        `SELECT a.id, a.course_id, c.professor_id, a.submission_type,
                (SELECT COUNT(*) FROM submissions s WHERE s.assignment_id = a.id) AS sub_count
         FROM assignments a
         JOIN courses c ON c.id = a.course_id
         WHERE a.id = $1 FOR UPDATE OF a`,
        [assignmentId]
      );
      const current = currentRes.rows[0];
      if (!current) {
        throw new HttpError(404, 'Assignment not found.', 'ASSIGNMENT_NOT_FOUND');
      }
      if (current.professor_id !== user.id) {
        throw new HttpError(403, 'You do not teach this course.', 'NOT_COURSE_OWNER');
      }
      if (body.submissionType !== current.submission_type && Number(current.sub_count) > 0) {
        throw new HttpError(
          409,
          'Cannot switch submission type after submissions have already been recorded.',
          'SUBMISSION_TYPE_LOCKED'
        );
      }

      const uniqueGroupIds = Array.from(new Set(body.targetGroupIds));
      if (body.targetScope === 'groups' && uniqueGroupIds.length > 0) {
        const valid = await client.query(
          'SELECT id FROM groups WHERE course_id = $1 AND id = ANY($2::uuid[])',
          [current.course_id, uniqueGroupIds]
        );
        if (valid.rowCount !== uniqueGroupIds.length) {
          throw new HttpError(400, 'Every target group must belong to this course.', 'INVALID_TARGET_GROUP');
        }
      }

      const result = await client.query<{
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
        `UPDATE assignments
         SET title = $1, description = $2, due_date = $3, onedrive_url = $4,
             submission_type = $5, target_scope = $6, updated_at = NOW()
         WHERE id = $7
         RETURNING id, course_id, title, description, due_date, onedrive_url, submission_type, target_scope, created_at, updated_at`,
        [
          body.title,
          body.description,
          body.dueDate,
          body.onedriveUrl,
          body.submissionType,
          body.targetScope,
          assignmentId,
        ]
      );

      await client.query('DELETE FROM assignment_target_groups WHERE assignment_id = $1', [assignmentId]);
      if (body.targetScope === 'groups') {
        for (const gid of uniqueGroupIds) {
          await client.query(
            'INSERT INTO assignment_target_groups (assignment_id, group_id) VALUES ($1, $2)',
            [assignmentId, gid]
          );
        }
      }

      return result.rows[0]!;
    });

    res.json({
      assignment: {
        id: updated.id,
        courseId: updated.course_id,
        title: updated.title,
        description: updated.description,
        dueDate: updated.due_date,
        onedriveUrl: updated.onedrive_url,
        submissionType: updated.submission_type,
        targetScope: updated.target_scope,
        createdAt: updated.created_at,
        updatedAt: updated.updated_at,
      },
    });
  })
);

/** Delete assignment inside own course (cascades submissions & targeting links). */
assignmentsRouter.delete(
  '/:id',
  requireRole('admin'),
  validate({ params: uuidParamSchema }),
  asyncHandler(async (req, res) => {
    const check = await pool.query<{ professor_id: string }>(
      `SELECT c.professor_id FROM assignments a JOIN courses c ON c.id = a.course_id WHERE a.id = $1`,
      [req.params.id!]
    );
    if (!check.rows[0]) {
      throw new HttpError(404, 'Assignment not found.', 'ASSIGNMENT_NOT_FOUND');
    }
    if (check.rows[0].professor_id !== req.user!.id) {
      throw new HttpError(403, 'You do not teach this course.', 'NOT_COURSE_OWNER');
    }
    await pool.query('DELETE FROM assignments WHERE id = $1', [req.params.id!]);
    res.json({ deleted: true });
  })
);
