/**
 * Groups module: create groups, list memberships & pending invites,
 * invite or instant-add members by student email or ID, accept/decline invites, and remove members.
 */
import { Router } from 'express';
import { z } from 'zod';
import { pool, withTransaction } from '../../config/db.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { uuidParamSchema, validate } from '../../middleware/validate.js';
import { asyncHandler, generateGroupCode } from '../../utils/helpers.js';
import { HttpError } from '../../utils/httpError.js';

const createGroupSchema = z.object({
  name: z.string().trim().min(2, 'Group name must be at least 2 characters.').max(120),
  description: z.string().trim().max(500).optional().default(''),
});

const addMemberSchema = z.object({
  identifier: z.string().trim().min(3, 'Enter a student email or student ID.').max(255),
  mode: z.enum(['invite', 'instant']).optional().default('invite'),
});

const memberParamsSchema = z.object({
  id: z.string().uuid('Invalid group ID.'),
  userId: z.string().uuid('Invalid user ID.'),
});

const respondInviteSchema = z.object({
  decision: z.enum(['accept', 'decline']),
});

export const groupsRouter = Router();
groupsRouter.use(requireAuth);

/** Return all groups (for admin targeting or overview) or groups the student belongs to / is invited to. */
groupsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const user = req.user!;

    if (user.role === 'admin') {
      const result = await pool.query<{
        id: string;
        name: string;
        code: string;
        description: string;
        created_at: string;
        created_by_name: string;
        active_count: string;
        invited_count: string;
      }>(
        `SELECT g.id, g.name, g.code, g.description, g.created_at,
                u.full_name AS created_by_name,
                COUNT(gm.id) FILTER (WHERE gm.status = 'active') AS active_count,
                COUNT(gm.id) FILTER (WHERE gm.status = 'invited') AS invited_count
         FROM groups g
         JOIN users u ON u.id = g.created_by
         LEFT JOIN group_members gm ON gm.group_id = g.id
         GROUP BY g.id, u.full_name
         ORDER BY g.created_at DESC`
      );

      res.json({
        groups: result.rows.map((r) => ({
          id: r.id,
          name: r.name,
          code: r.code,
          description: r.description,
          createdAt: r.created_at,
          createdByName: r.created_by_name,
          activeMemberCount: Number(r.active_count),
          invitedMemberCount: Number(r.invited_count),
          members: [],
        })),
      });
      return;
    }

    // Fetch groups where the student has any membership row (active or invited).
    const groupRows = await pool.query<{
      id: string;
      name: string;
      code: string;
      description: string;
      created_at: string;
      my_role: 'leader' | 'member';
      my_status: 'invited' | 'active';
    }>(
      `SELECT g.id, g.name, g.code, g.description, g.created_at,
              gm.member_role AS my_role, gm.status AS my_status
       FROM groups g
       JOIN group_members gm ON gm.group_id = g.id
       WHERE gm.user_id = $1
       ORDER BY (gm.status = 'invited') DESC, g.created_at DESC`,
      [user.id]
    );

    const groupIds = groupRows.rows.map((g) => g.id);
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
      const members = await pool.query<{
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

      for (const m of members.rows) {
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
      groups: groupRows.rows.map((g) => {
        const members = membersByGroup.get(g.id) ?? [];
        return {
          id: g.id,
          name: g.name,
          code: g.code,
          description: g.description,
          createdAt: g.created_at,
          myRole: g.my_role,
          myStatus: g.my_status,
          activeMemberCount: members.filter((m) => m.status === 'active').length,
          invitedMemberCount: members.filter((m) => m.status === 'invited').length,
          members,
        };
      }),
    });
  })
);

/** Create a new group and register the creating student as active leader. */
groupsRouter.post(
  '/',
  requireRole('student'),
  validate({ body: createGroupSchema }),
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const { name, description } = req.body as z.infer<typeof createGroupSchema>;

    const created = await withTransaction(async (client) => {
      // Retry on rare code collision.
      let code = generateGroupCode();
      for (let attempt = 0; attempt < 5; attempt++) {
        const clash = await client.query('SELECT 1 FROM groups WHERE code = $1', [code]);
        if (!clash.rowCount) break;
        code = generateGroupCode();
      }

      const groupResult = await client.query<{
        id: string;
        name: string;
        code: string;
        description: string;
        created_at: string;
      }>(
        `INSERT INTO groups (name, code, description, created_by)
         VALUES ($1, $2, $3, $4)
         RETURNING id, name, code, description, created_at`,
        [name, code, description, user.id]
      );

      const group = groupResult.rows[0]!;
      await client.query(
        `INSERT INTO group_members (group_id, user_id, member_role, status, invited_by, joined_at)
         VALUES ($1, $2, 'leader', 'active', $2, NOW())`,
        [group.id, user.id]
      );

      return group;
    });

    res.status(201).json({
      group: {
        id: created.id,
        name: created.name,
        code: created.code,
        description: created.description,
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

/** Invite or directly add a student by email address or student ID. */
groupsRouter.post(
  '/:id/members',
  validate({ params: uuidParamSchema, body: addMemberSchema }),
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const groupId = req.params.id!;
    const { identifier, mode } = req.body as z.infer<typeof addMemberSchema>;

    // Ensure caller is an active group member (or admin).
    if (user.role !== 'admin') {
      const membership = await pool.query<{ status: string }>(
        'SELECT status FROM group_members WHERE group_id = $1 AND user_id = $2',
        [groupId, user.id]
      );
      if (membership.rows[0]?.status !== 'active') {
        throw new HttpError(403, 'Only active members of this group can invite teammates.', 'FORBIDDEN');
      }
    }

    // Look up the target student by email or student_id (case-insensitive).
    const normalized = identifier.trim().toLowerCase();
    const targetResult = await pool.query<{
      id: string;
      student_id: string;
      full_name: string;
      email: string;
      avatar_color: string;
      role: string;
    }>(
      `SELECT id, student_id, full_name, email, avatar_color, role
       FROM users
       WHERE role = 'student' AND (lower(email) = $1 OR lower(student_id) = $1)`,
      [normalized]
    );

    const target = targetResult.rows[0];
    if (!target) {
      throw new HttpError(
        404,
        'No student found with that email or student ID.',
        'STUDENT_NOT_FOUND'
      );
    }

    const existing = await pool.query<{ status: 'invited' | 'active' }>(
      'SELECT status FROM group_members WHERE group_id = $1 AND user_id = $2',
      [groupId, target.id]
    );

    if (existing.rows[0]) {
      const currentStatus = existing.rows[0].status;
      if (currentStatus === 'active') {
        throw new HttpError(409, `${target.full_name} is already active in this group.`, 'ALREADY_MEMBER');
      }
      if (mode === 'instant') {
        await pool.query(
          `UPDATE group_members SET status = 'active', joined_at = NOW() WHERE group_id = $1 AND user_id = $2`,
          [groupId, target.id]
        );
        res.json({
          member: {
            id: target.id,
            studentId: target.student_id,
            fullName: target.full_name,
            email: target.email,
            avatarColor: target.avatar_color,
            memberRole: 'member',
            status: 'active',
          },
          action: 'promoted_to_active',
        });
        return;
      }
      throw new HttpError(409, `${target.full_name} already has a pending invite.`, 'ALREADY_INVITED');
    }

    const status = mode === 'instant' ? 'active' : 'invited';
    await pool.query(
      `INSERT INTO group_members (group_id, user_id, member_role, status, invited_by, joined_at)
       VALUES ($1, $2, 'member', $3, $4, $5)`,
      [groupId, target.id, status, user.id, status === 'active' ? new Date().toISOString() : null]
    );

    res.status(201).json({
      member: {
        id: target.id,
        studentId: target.student_id,
        fullName: target.full_name,
        email: target.email,
        avatarColor: target.avatar_color,
        memberRole: 'member',
        status,
      },
      action: status === 'active' ? 'added' : 'invited',
    });
  })
);

/** Accept or decline a pending group invitation for the signed-in student. */
groupsRouter.post(
  '/:id/respond',
  requireRole('student'),
  validate({ params: uuidParamSchema, body: respondInviteSchema }),
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const groupId = req.params.id!;
    const { decision } = req.body as z.infer<typeof respondInviteSchema>;

    const existing = await pool.query<{ status: string }>(
      'SELECT status FROM group_members WHERE group_id = $1 AND user_id = $2',
      [groupId, user.id]
    );

    if (!existing.rows[0] || existing.rows[0].status !== 'invited') {
      throw new HttpError(404, 'No pending invitation found for this group.', 'INVITE_NOT_FOUND');
    }

    if (decision === 'accept') {
      await pool.query(
        `UPDATE group_members SET status = 'active', joined_at = NOW() WHERE group_id = $1 AND user_id = $2`,
        [groupId, user.id]
      );
      res.json({ status: 'active' });
      return;
    }

    await pool.query('DELETE FROM group_members WHERE group_id = $1 AND user_id = $2', [
      groupId,
      user.id,
    ]);
    res.json({ status: 'declined' });
  })
);

/** Remove a member from a group (leaders/admins) or allow a student to leave. */
groupsRouter.delete(
  '/:id/members/:userId',
  validate({ params: memberParamsSchema }),
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const { id: groupId, userId: targetUserId } = req.params as z.infer<typeof memberParamsSchema>;

    const isSelf = user.id === targetUserId;
    if (user.role !== 'admin' && !isSelf) {
      const caller = await pool.query<{ member_role: string; status: string }>(
        'SELECT member_role, status FROM group_members WHERE group_id = $1 AND user_id = $2',
        [groupId, user.id]
      );
      if (caller.rows[0]?.status !== 'active' || caller.rows[0]?.member_role !== 'leader') {
        throw new HttpError(403, 'Only group leaders can remove other members.', 'FORBIDDEN');
      }
    }

    await withTransaction(async (client) => {
      const deleted = await client.query<{ member_role: string }>(
        'DELETE FROM group_members WHERE group_id = $1 AND user_id = $2 RETURNING member_role',
        [groupId, targetUserId]
      );
      if (!deleted.rowCount) {
        throw new HttpError(404, 'Member not found in this group.', 'MEMBER_NOT_FOUND');
      }

      // Keep group leadership valid when a leader leaves.
      if (deleted.rows[0]?.member_role === 'leader') {
        const nextMember = await client.query<{ user_id: string }>(
          `SELECT user_id FROM group_members
           WHERE group_id = $1 AND status = 'active'
           ORDER BY joined_at ASC NULLS LAST
           LIMIT 1`,
          [groupId]
        );
        if (nextMember.rows[0]) {
          await client.query(
            `UPDATE group_members SET member_role = 'leader' WHERE group_id = $1 AND user_id = $2`,
            [groupId, nextMember.rows[0].user_id]
          );
        }
      }
    });

    res.json({ removed: true });
  })
);
