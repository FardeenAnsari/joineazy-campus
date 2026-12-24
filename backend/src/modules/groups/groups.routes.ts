/**
 * Course-scoped groups module (Version A: at most one active group per student per course).
 * Enforces course enrollment before inviting/joining, explicit leader_id invariant,
 * and safe leadership auto-transfer (or deletion/block) when a leader leaves.
 */
import { Router } from 'express';
import { z } from 'zod';
import { pool, withTransaction } from '../../config/db.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { uuidParamSchema, validate } from '../../middleware/validate.js';
import { asyncHandler, generateGroupCode } from '../../utils/helpers.js';
import { HttpError } from '../../utils/httpError.js';
import { assertProfessorOwnsCourse, assertStudentEnrolled } from '../submissions/submissions.service.js';

const listQuerySchema = z.object({
  courseId: z.string().uuid().optional(),
});

const createGroupSchema = z.object({
  courseId: z.string().uuid('Select a course for this group.'),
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

/** Return groups scoped to caller (professor: own courses; student: active/invited memberships). */
groupsRouter.get(
  '/',
  validate({ query: listQuerySchema }),
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const { courseId } = req.query as z.infer<typeof listQuerySchema>;

    if (user.role === 'admin') {
      if (courseId) await assertProfessorOwnsCourse(user.id, courseId);
      const result = await pool.query<{
        id: string;
        course_id: string;
        course_code: string;
        name: string;
        code: string;
        description: string;
        leader_id: string;
        leader_name: string;
        created_at: string;
        active_count: string;
        invited_count: string;
      }>(
        `SELECT g.id, g.course_id, c.code AS course_code, g.name, g.code, g.description,
                g.leader_id, lu.full_name AS leader_name, g.created_at,
                COUNT(gm.id) FILTER (WHERE gm.status = 'active') AS active_count,
                COUNT(gm.id) FILTER (WHERE gm.status = 'invited') AS invited_count
         FROM groups g
         JOIN courses c ON c.id = g.course_id
         JOIN users lu ON lu.id = g.leader_id
         LEFT JOIN group_members gm ON gm.group_id = g.id
         WHERE c.professor_id = $1
           AND ($2::uuid IS NULL OR g.course_id = $2)
         GROUP BY g.id, c.code, lu.full_name
         ORDER BY c.code ASC, g.name ASC`,
        [user.id, courseId ?? null]
      );

      res.json({
        groups: result.rows.map((r) => ({
          id: r.id,
          courseId: r.course_id,
          courseCode: r.course_code,
          name: r.name,
          code: r.code,
          description: r.description,
          leaderId: r.leader_id,
          leaderName: r.leader_name,
          createdAt: r.created_at,
          activeMemberCount: Number(r.active_count),
          invitedMemberCount: Number(r.invited_count),
          members: [],
        })),
      });
      return;
    }

    if (courseId) await assertStudentEnrolled(user.id, courseId);

    const groupRows = await pool.query<{
      id: string;
      course_id: string;
      course_code: string;
      course_title: string;
      name: string;
      code: string;
      description: string;
      leader_id: string;
      leader_name: string;
      created_at: string;
      my_role: 'leader' | 'member';
      my_status: 'invited' | 'active';
    }>(
      `SELECT g.id, g.course_id, c.code AS course_code, c.title AS course_title,
              g.name, g.code, g.description, g.leader_id, lu.full_name AS leader_name,
              g.created_at, gm.member_role AS my_role, gm.status AS my_status
       FROM groups g
       JOIN courses c ON c.id = g.course_id
       JOIN users lu ON lu.id = g.leader_id
       JOIN group_members gm ON gm.group_id = g.id
       WHERE gm.user_id = $1
         AND ($2::uuid IS NULL OR g.course_id = $2)
       ORDER BY (gm.status = 'invited') DESC, c.code ASC, g.name ASC`,
      [user.id, courseId ?? null]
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
          courseId: g.course_id,
          courseCode: g.course_code,
          courseTitle: g.course_title,
          name: g.name,
          code: g.code,
          description: g.description,
          leaderId: g.leader_id,
          leaderName: g.leader_name,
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

/** Create a course-scoped group; creating student becomes active leader. */
groupsRouter.post(
  '/',
  requireRole('student'),
  validate({ body: createGroupSchema }),
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const { courseId, name, description } = req.body as z.infer<typeof createGroupSchema>;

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

      const groupResult = await client.query<{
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

      const group = groupResult.rows[0]!;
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

/** Invite or instant-add a student enrolled in the group's course. */
groupsRouter.post(
  '/:id/members',
  validate({ params: uuidParamSchema, body: addMemberSchema }),
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const groupId = req.params.id!;
    const { identifier, mode } = req.body as z.infer<typeof addMemberSchema>;

    const groupRes = await pool.query<{ id: string; course_id: string; professor_id: string }>(
      `SELECT g.id, g.course_id, c.professor_id
       FROM groups g
       JOIN courses c ON c.id = g.course_id
       WHERE g.id = $1`,
      [groupId]
    );
    const group = groupRes.rows[0];
    if (!group) {
      throw new HttpError(404, 'Group not found.', 'GROUP_NOT_FOUND');
    }

    if (user.role === 'admin') {
      if (group.professor_id !== user.id) {
        throw new HttpError(403, 'You do not teach this course.', 'NOT_COURSE_OWNER');
      }
    } else {
      const membership = await pool.query<{ status: string }>(
        'SELECT status FROM group_members WHERE group_id = $1 AND user_id = $2',
        [groupId, user.id]
      );
      if (membership.rows[0]?.status !== 'active') {
        throw new HttpError(403, 'Only active members of this group can invite teammates.', 'FORBIDDEN');
      }
    }

    const normalized = identifier.trim().toLowerCase();
    const targetResult = await pool.query<{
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
    const target = targetResult.rows[0];
    if (!target) {
      throw new HttpError(404, 'No student found with that email or student ID.', 'STUDENT_NOT_FOUND');
    }

    // Course-scoped rule: target must be enrolled in this group's course.
    const enrolled = await pool.query(
      'SELECT 1 FROM course_enrollments WHERE course_id = $1 AND student_id = $2',
      [group.course_id, target.id]
    );
    if (!enrolled.rowCount) {
      throw new HttpError(
        400,
        `${target.full_name} is not enrolled in this course.`,
        'NOT_ENROLLED'
      );
    }

    const existing = await pool.query<{ status: 'invited' | 'active' }>(
      'SELECT status FROM group_members WHERE group_id = $1 AND user_id = $2',
      [groupId, target.id]
    );

    if (mode === 'instant') {
      const otherActive = await pool.query(
        `SELECT 1 FROM group_members
         WHERE course_id = $1 AND user_id = $2 AND status = 'active' AND group_id <> $3`,
        [group.course_id, target.id, groupId]
      );
      if (otherActive.rowCount) {
        throw new HttpError(
          409,
          `${target.full_name} already belongs to another active group in this course.`,
          'ALREADY_IN_COURSE_GROUP'
        );
      }
    }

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
      `INSERT INTO group_members (group_id, course_id, user_id, member_role, status, invited_by, joined_at)
       VALUES ($1, $2, $3, 'member', $4, $5, $6)`,
      [groupId, group.course_id, target.id, status, user.id, status === 'active' ? new Date().toISOString() : null]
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

/** Accept or decline a pending group invitation (enforces one active group per course). */
groupsRouter.post(
  '/:id/respond',
  requireRole('student'),
  validate({ params: uuidParamSchema, body: respondInviteSchema }),
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const groupId = req.params.id!;
    const { decision } = req.body as z.infer<typeof respondInviteSchema>;

    const existing = await pool.query<{ status: string; course_id: string }>(
      'SELECT status, course_id FROM group_members WHERE group_id = $1 AND user_id = $2',
      [groupId, user.id]
    );
    const invite = existing.rows[0];
    if (!invite || invite.status !== 'invited') {
      throw new HttpError(404, 'No pending invitation found for this group.', 'INVITE_NOT_FOUND');
    }

    if (decision === 'accept') {
      const otherActive = await pool.query(
        `SELECT 1 FROM group_members
         WHERE course_id = $1 AND user_id = $2 AND status = 'active' AND group_id <> $3`,
        [invite.course_id, user.id, groupId]
      );
      if (otherActive.rowCount) {
        throw new HttpError(
          409,
          'Leave your current active group in this course before accepting another invite.',
          'ALREADY_IN_COURSE_GROUP'
        );
      }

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

/**
 * Remove a member (leader/owning professor) or leave a group (self).
 * ADR-003: if the leader leaves and other active members exist, auto-transfer leader_id
 * to the earliest-joined active member. If the leader is the sole active member, delete
 * the empty group when no submissions exist; otherwise return 409 LEADER_ONLY_MEMBER.
 */
groupsRouter.delete(
  '/:id/members/:userId',
  validate({ params: memberParamsSchema }),
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const { id: groupId, userId: targetUserId } = req.params as z.infer<typeof memberParamsSchema>;

    const grpCheck = await pool.query<{ id: string; professor_id: string; leader_id: string }>(
      `SELECT g.id, c.professor_id, g.leader_id
       FROM groups g JOIN courses c ON c.id = g.course_id WHERE g.id = $1`,
      [groupId]
    );
    const grp = grpCheck.rows[0];
    if (!grp) {
      throw new HttpError(404, 'Group not found.', 'GROUP_NOT_FOUND');
    }

    const isSelf = user.id === targetUserId;
    if (user.role === 'admin') {
      if (grp.professor_id !== user.id) {
        throw new HttpError(403, 'You do not teach this course.', 'NOT_COURSE_OWNER');
      }
    } else if (!isSelf && grp.leader_id !== user.id) {
      throw new HttpError(403, 'Only the group leader can remove other members.', 'FORBIDDEN');
    }

    const outcome = await withTransaction(async (client) => {
      const targetRow = await client.query<{ member_role: string; status: string }>(
        'SELECT member_role, status FROM group_members WHERE group_id = $1 AND user_id = $2 FOR UPDATE',
        [groupId, targetUserId]
      );
      if (!targetRow.rows[0]) {
        throw new HttpError(404, 'Member not found in this group.', 'MEMBER_NOT_FOUND');
      }

      const wasLeader = targetRow.rows[0].member_role === 'leader';

      if (wasLeader) {
        const nextMember = await client.query<{ user_id: string; full_name: string }>(
          `SELECT gm.user_id, u.full_name
           FROM group_members gm
           JOIN users u ON u.id = gm.user_id
           WHERE gm.group_id = $1 AND gm.status = 'active' AND gm.user_id <> $2
           ORDER BY gm.joined_at ASC NULLS LAST, gm.invited_at ASC
           LIMIT 1`,
          [groupId, targetUserId]
        );

        if (!nextMember.rows[0]) {
          const subCount = await client.query<{ c: string }>(
            'SELECT COUNT(*) AS c FROM submissions WHERE group_id = $1',
            [groupId]
          );
          if (Number(subCount.rows[0]?.c ?? 0) > 0) {
            throw new HttpError(
              409,
              'Cannot leave as the only member of a group with recorded submissions.',
              'LEADER_ONLY_MEMBER'
            );
          }
          await client.query('DELETE FROM groups WHERE id = $1', [groupId]);
          return { removed: true, groupDeleted: true, newLeaderId: null };
        }

        // Remove old leader first so single-leader partial unique index never collides.
        await client.query('DELETE FROM group_members WHERE group_id = $1 AND user_id = $2', [
          groupId,
          targetUserId,
        ]);
        await client.query(
          `UPDATE group_members SET member_role = 'leader' WHERE group_id = $1 AND user_id = $2`,
          [groupId, nextMember.rows[0].user_id]
        );
        await client.query('UPDATE groups SET leader_id = $2 WHERE id = $1', [
          groupId,
          nextMember.rows[0].user_id,
        ]);
        return {
          removed: true,
          groupDeleted: false,
          newLeaderId: nextMember.rows[0].user_id,
          newLeaderName: nextMember.rows[0].full_name,
        };
      }

      await client.query('DELETE FROM group_members WHERE group_id = $1 AND user_id = $2', [
        groupId,
        targetUserId,
      ]);
      return { removed: true, groupDeleted: false, newLeaderId: grp.leader_id };
    });

    res.json(outcome);
  })
);
