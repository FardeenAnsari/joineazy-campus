/**
 * Authentication module: student registration, email/password login, and current profile lookup.
 * Public registration strictly creates student accounts to prevent role-escalation attacks.
 */
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { pool } from '../../config/db.js';
import { asyncHandler, generateStudentId } from '../../utils/helpers.js';
import { HttpError } from '../../utils/httpError.js';
import { requireAuth, signAccessToken } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';

const AVATAR_COLORS = ['#2A8C6A', '#2F7E7E', '#C97B3A', '#3E6B5C', '#6E7F75', '#8C6239'];

const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter your full name.').max(120),
  email: z.string().trim().email('Enter a valid email address.').max(255).toLowerCase(),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(100),
  studentId: z
    .string()
    .trim()
    .max(32)
    .optional()
    .transform((v) => (v && v.length > 0 ? v.toUpperCase() : undefined)),
});

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.').toLowerCase(),
  password: z.string().min(1, 'Enter your password.'),
});

export const authRouter = Router();

export function redirectToForRole(role: 'student' | 'admin'): '/student' | '/professor' {
  return role === 'admin' ? '/professor' : '/student';
}

authRouter.post(
  '/register',
  validate({ body: registerSchema }),
  asyncHandler(async (req, res) => {
    const { fullName, email, password, studentId } = req.body as z.infer<typeof registerSchema>;

    const existingEmail = await pool.query('SELECT 1 FROM users WHERE lower(email) = $1', [email]);
    if (existingEmail.rowCount && existingEmail.rowCount > 0) {
      throw new HttpError(409, 'An account with this email already exists.', 'EMAIL_IN_USE');
    }

    const assignedStudentId = studentId ?? generateStudentId();
    const existingSid = await pool.query('SELECT 1 FROM users WHERE lower(student_id) = lower($1)', [
      assignedStudentId,
    ]);
    if (existingSid.rowCount && existingSid.rowCount > 0) {
      throw new HttpError(409, 'This student ID is already registered.', 'STUDENT_ID_IN_USE');
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const avatarColor = AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)]!;

    const result = await pool.query<{
      id: string;
      student_id: string;
      full_name: string;
      email: string;
      role: 'student';
      avatar_color: string;
      created_at: string;
    }>(
      `INSERT INTO users (student_id, full_name, email, password_hash, role, avatar_color)
       VALUES ($1, $2, $3, $4, 'student', $5)
       RETURNING id, student_id, full_name, email, role, avatar_color, created_at`,
      [assignedStudentId, fullName, email, passwordHash, avatarColor]
    );

    const row = result.rows[0]!;
    const token = signAccessToken({ id: row.id, role: row.role, email: row.email });

    res.status(201).json({
      token,
      redirectTo: redirectToForRole(row.role),
      user: {
        id: row.id,
        studentId: row.student_id,
        fullName: row.full_name,
        email: row.email,
        role: row.role,
        avatarColor: row.avatar_color,
        createdAt: row.created_at,
      },
    });
  })
);

authRouter.post(
  '/login',
  validate({ body: loginSchema }),
  asyncHandler(async (req, res) => {
    const { email, password } = req.body as z.infer<typeof loginSchema>;

    const result = await pool.query<{
      id: string;
      student_id: string | null;
      full_name: string;
      email: string;
      password_hash: string;
      role: 'student' | 'admin';
      avatar_color: string;
      created_at: string;
    }>(
      `SELECT id, student_id, full_name, email, password_hash, role, avatar_color, created_at
       FROM users WHERE lower(email) = $1`,
      [email]
    );

    const row = result.rows[0];
    if (!row) {
      throw new HttpError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
    }

    const passwordMatches = await bcrypt.compare(password, row.password_hash);
    if (!passwordMatches) {
      throw new HttpError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
    }

    const token = signAccessToken({ id: row.id, role: row.role, email: row.email });

    res.json({
      token,
      redirectTo: redirectToForRole(row.role),
      user: {
        id: row.id,
        studentId: row.student_id,
        fullName: row.full_name,
        email: row.email,
        role: row.role,
        avatarColor: row.avatar_color,
        createdAt: row.created_at,
      },
    });
  })
);

authRouter.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json({ user: req.user, redirectTo: redirectToForRole(req.user!.role) });
  })
);
