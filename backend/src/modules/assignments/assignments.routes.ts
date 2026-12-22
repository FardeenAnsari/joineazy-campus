/**
 * Assignments module: professors create/edit/delete assignments (all students or specific groups);
 * students view all assignments visible to them with their own submission state and group progress.
 */
import { Router } from 'express';
import { z } from 'zod';
import { pool, withTransaction } from '../../config/db.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { uuidParamSchema, validate } from '../../middleware/validate.js';
import { asyncHandler, isSafeSubmissionUrl } from '../../utils/helpers.js';
import { HttpError } from '../../utils/httpError.js';

const assignmentBodySchema = z
  .object({
    title: z.string().trim().min(3, 'Title must be at least 3 characters.').max(180),
    description: z.string().trim().min(10, 'Add a brief description (at least 10 characters).').max(4000),
    dueDate: z.string().datetime({ offset: true, message: 'Provide a valid ISO due date.' }),
    onedriveUrl: z
      .string()
      .trim()
      .url('Enter a valid OneDrive submission URL.')
      .refine(isSafeSubmissionUrl, 'Link must use http:// or https://.'),
    targetScope: z.enum(['all', 'groups']),
    targetGroupIds: z.array(z.string().uuid()).optional().default([]),
  })
  .refine(
    (data) => data.targetScope === 'all' || data.targetGroupIds.length > 0,
    { message: 'Select at least one group when targeting specific groups.', path: ['targetGroupIds'] }
  );

export const assignmentsRouter = Router();
assignmentsRouter.use(requireAuth);

assignmentsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const user = req.user!;

    if (user.role === 'admin') {
      const result = await pool.query<{
        id: string;
        title: string;
        description: string;
        due_date: string;
        onedrive_url: string;
        target_scope: 'all' | 'groups';
        created_at: string;
        updated_at: string;
        target_groups: Array<{ id: string; name: string; code: string }>;
        expected_count: string;
        confirmed_count: string;
        step_one_count: string;
      }>(
        `SELECT a.id, a.title, a.description, a.due_date, a.onedrive_url, a.target_scope,
                a.created_at, a.updated_at,
                COALESCE(
                  (SELECT json_agg(json_build_object('id', g.id, 'name', g.name, 'code', g.code) ORDER BY g.name)
                   FROM assignment_target_groups atg
                   JOIN groups g ON g.id = atg.group_id
                   WHERE atg.assignment_id = a.id),
                  '[]'::json
                ) AS target_groups,
                CASE
                  WHEN a.target_scope = 'all' THEN (SELECT COUNT(*) FROM users u WHERE u.role = 'student')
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
         ORDER BY a.due_date ASC`
      );

      res.json({
        assignments: result.rows.map((r) => ({
          id: r.id,
          title: r.title,
          description: r.description,
          dueDate: r.due_date,
          onedriveUrl: r.onedrive_url,
          targetScope: r.target_scope,
          targetGroups: r.target_groups,
          createdAt: r.created_at,
          updatedAt: r.updated_at,
          stats: {
            expectedCount: Number(r.expected_count),
            confirmedCount: Number(r.confirmed_count),
            stepOneCount: Number(r.step_one_count),
          },
        })),
      });
      return;
    }

    // Student view: include assignments targeting all students or any group where student is active.
    const result = await pool.query<{
      id: string;
      title: string;
      description: string;
      due_date: string;
      onedrive_url: string;
      target_scope: 'all' | 'groups';
      created_at: string;
      created_by_name: string;
      submission_status: 'step_one_verified' | 'confirmed' | null;
      step_one_at: string | null;
      confirmed_at: string | null;
      submission_note: string | null;
      target_groups: Array<{ id: string; name: string; code: string }>;
      group_total_members: string;
      group_confirmed_members: string;
      group_step_one_members: string;
    }>(
      `WITH my_groups AS (
         SELECT group_id FROM group_members WHERE user_id = $1 AND status = 'active'
       ),
       my_peers AS (
         SELECT DISTINCT gm.user_id
         FROM group_members gm
         JOIN my_groups mg ON mg.group_id = gm.group_id
         WHERE gm.status = 'active'
       )
       SELECT a.id, a.title, a.description, a.due_date, a.onedrive_url, a.target_scope,
              a.created_at, u.full_name AS created_by_name,
              s.status AS submission_status,
              s.step_one_at,
              s.confirmed_at,
              s.note AS submission_note,
              COALESCE(
                (SELECT json_agg(json_build_object('id', g.id, 'name', g.name, 'code', g.code) ORDER BY g.name)
                 FROM assignment_target_groups atg
                 JOIN groups g ON g.id = atg.group_id
                 WHERE atg.assignment_id = a.id),
                '[]'::json
              ) AS target_groups,
              (SELECT COUNT(*) FROM my_peers) AS group_total_members,
              (SELECT COUNT(*) FROM my_peers mp
                 JOIN submissions ps ON ps.assignment_id = a.id AND ps.student_id = mp.user_id AND ps.status = 'confirmed'
              ) AS group_confirmed_members,
              (SELECT COUNT(*) FROM my_peers mp
                 JOIN submissions ps ON ps.assignment_id = a.id AND ps.student_id = mp.user_id AND ps.status = 'step_one_verified'
              ) AS group_step_one_members
       FROM assignments a
       JOIN users u ON u.id = a.created_by
       LEFT JOIN submissions s ON s.assignment_id = a.id AND s.student_id = $1
       WHERE a.target_scope = 'all'
          OR EXISTS (
            SELECT 1 FROM assignment_target_groups atg
            JOIN my_groups mg ON mg.group_id = atg.group_id
            WHERE atg.assignment_id = a.id
          )
       ORDER BY a.due_date ASC`,
      [user.id]
    );

    res.json({
      assignments: result.rows.map((r) => ({
        id: r.id,
        title: r.title,
        description: r.description,
        dueDate: r.due_date,
        onedriveUrl: r.onedrive_url,
        targetScope: r.target_scope,
        targetGroups: r.target_groups,
        createdAt: r.created_at,
        createdByName: r.created_by_name,
        mySubmission: r.submission_status
          ? {
              status: r.submission_status,
              stepOneAt: r.step_one_at,
              confirmedAt: r.confirmed_at,
              note: r.submission_note ?? '',
            }
          : null,
        groupProgress: {
          totalMembers: Number(r.group_total_members),
          confirmedMembers: Number(r.group_confirmed_members),
          stepOneMembers: Number(r.group_step_one_members),
        },
      })),
    });
  })
);

assignmentsRouter.post(
  '/',
  requireRole('admin'),
  validate({ body: assignmentBodySchema }),
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const body = req.body as z.infer<typeof assignmentBodySchema>;

    const created = await withTransaction(async (client) => {
      const insertResult = await client.query<{
        id: string;
        title: string;
        description: string;
        due_date: string;
        onedrive_url: string;
        target_scope: 'all' | 'groups';
        created_at: string;
        updated_at: string;
      }>(
        `INSERT INTO assignments (title, description, due_date, onedrive_url, target_scope, created_by)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, title, description, due_date, onedrive_url, target_scope, created_at, updated_at`,
        [body.title, body.description, body.dueDate, body.onedriveUrl, body.targetScope, user.id]
      );

      const assignment = insertResult.rows[0]!;
      if (body.targetScope === 'groups' && body.targetGroupIds.length > 0) {
        const uniqueGroupIds = Array.from(new Set(body.targetGroupIds));
        for (const groupId of uniqueGroupIds) {
          await client.query(
            `INSERT INTO assignment_target_groups (assignment_id, group_id) VALUES ($1, $2)`,
            [assignment.id, groupId]
          );
        }
      }
      return assignment;
    });

    res.status(201).json({
      assignment: {
        id: created.id,
        title: created.title,
        description: created.description,
        dueDate: created.due_date,
        onedriveUrl: created.onedrive_url,
        targetScope: created.target_scope,
        createdAt: created.created_at,
        updatedAt: created.updated_at,
      },
    });
  })
);

assignmentsRouter.put(
  '/:id',
  requireRole('admin'),
  validate({ params: uuidParamSchema, body: assignmentBodySchema }),
  asyncHandler(async (req, res) => {
    const assignmentId = req.params.id!;
    const body = req.body as z.infer<typeof assignmentBodySchema>;

    const updated = await withTransaction(async (client) => {
      const result = await client.query<{
        id: string;
        title: string;
        description: string;
        due_date: string;
        onedrive_url: string;
        target_scope: 'all' | 'groups';
        created_at: string;
        updated_at: string;
      }>(
        `UPDATE assignments
         SET title = $1, description = $2, due_date = $3, onedrive_url = $4,
             target_scope = $5, updated_at = NOW()
         WHERE id = $6
         RETURNING id, title, description, due_date, onedrive_url, target_scope, created_at, updated_at`,
        [body.title, body.description, body.dueDate, body.onedriveUrl, body.targetScope, assignmentId]
      );

      if (!result.rows[0]) {
        throw new HttpError(404, 'Assignment not found.', 'ASSIGNMENT_NOT_FOUND');
      }

      // Replace group targeting links atomically.
      await client.query('DELETE FROM assignment_target_groups WHERE assignment_id = $1', [assignmentId]);
      if (body.targetScope === 'groups' && body.targetGroupIds.length > 0) {
        const uniqueGroupIds = Array.from(new Set(body.targetGroupIds));
        for (const groupId of uniqueGroupIds) {
          await client.query(
            `INSERT INTO assignment_target_groups (assignment_id, group_id) VALUES ($1, $2)`,
            [assignmentId, groupId]
          );
        }
      }

      return result.rows[0];
    });

    res.json({
      assignment: {
        id: updated.id,
        title: updated.title,
        description: updated.description,
        dueDate: updated.due_date,
        onedriveUrl: updated.onedrive_url,
        targetScope: updated.target_scope,
        createdAt: updated.created_at,
        updatedAt: updated.updated_at,
      },
    });
  })
);

assignmentsRouter.delete(
  '/:id',
  requireRole('admin'),
  validate({ params: uuidParamSchema }),
  asyncHandler(async (req, res) => {
    const result = await pool.query('DELETE FROM assignments WHERE id = $1 RETURNING id', [
      req.params.id!,
    ]);
    if (!result.rowCount) {
      throw new HttpError(404, 'Assignment not found.', 'ASSIGNMENT_NOT_FOUND');
    }
    res.json({ deleted: true });
  })
);
