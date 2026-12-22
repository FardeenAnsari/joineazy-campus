/**
 * Student directory lookup routes for group invitations.
 * Lets authenticated users search students by name, email, or student_id.
 */
import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../config/db.js';
import { requireAuth } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler, escapeLikePattern } from '../../utils/helpers.js';

const searchSchema = z.object({
  q: z.string().trim().max(120).optional().default(''),
});

export const studentsRouter = Router();
studentsRouter.use(requireAuth);

studentsRouter.get(
  '/search',
  validate({ query: searchSchema }),
  asyncHandler(async (req, res) => {
    const query = (req.query as z.infer<typeof searchSchema>).q;
    const likePattern = `%${escapeLikePattern(query.toLowerCase())}%`;

    const result = await pool.query<{
      id: string;
      student_id: string;
      full_name: string;
      email: string;
      avatar_color: string;
    }>(
      `SELECT id, student_id, full_name, email, avatar_color
       FROM users
       WHERE role = 'student'
         AND (
           $1 = '%%'
           OR lower(full_name) LIKE $1 ESCAPE '\\'
           OR lower(email) LIKE $1 ESCAPE '\\'
           OR lower(student_id) LIKE $1 ESCAPE '\\'
         )
       ORDER BY full_name ASC
       LIMIT 20`,
      [likePattern]
    );

    res.json({
      students: result.rows.map((r) => ({
        id: r.id,
        studentId: r.student_id,
        fullName: r.full_name,
        email: r.email,
        avatarColor: r.avatar_color,
      })),
    });
  })
);
