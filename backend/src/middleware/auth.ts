/**
 * JWT authentication and role-based access control middleware.
 * Hydrates req.user from the signed token and rejects stale/deleted accounts.
 */
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { pool } from '../config/db.js';
import { HttpError } from '../utils/httpError.js';

export type UserRole = 'student' | 'admin';

export interface AuthUser {
  id: string;
  studentId: string | null;
  fullName: string;
  email: string;
  role: UserRole;
  avatarColor: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

interface JwtPayload {
  sub: string;
  role: UserRole;
  email: string;
}

export function signAccessToken(user: { id: string; role: UserRole; email: string }): string {
  return jwt.sign(
    { sub: user.id, role: user.role, email: user.email },
    env.JWT_SECRET,
    { expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'] }
  );
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      throw new HttpError(401, 'Authentication token is required.', 'AUTH_REQUIRED');
    }

    const token = header.slice(7).trim();
    if (!token) {
      throw new HttpError(401, 'Authentication token is empty.', 'AUTH_REQUIRED');
    }

    let payload: JwtPayload;
    try {
      payload = jwt.verify(token, env.JWT_SECRET) as JwtPayload;
    } catch {
      throw new HttpError(401, 'Session expired or token is invalid.', 'INVALID_TOKEN');
    }

    const result = await pool.query<{
      id: string;
      student_id: string | null;
      full_name: string;
      email: string;
      role: UserRole;
      avatar_color: string;
    }>(
      'SELECT id, student_id, full_name, email, role, avatar_color FROM users WHERE id = $1',
      [payload.sub]
    );

    const row = result.rows[0];
    if (!row) {
      throw new HttpError(401, 'Account no longer exists.', 'ACCOUNT_NOT_FOUND');
    }

    req.user = {
      id: row.id,
      studentId: row.student_id,
      fullName: row.full_name,
      email: row.email,
      role: row.role,
      avatarColor: row.avatar_color,
    };

    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new HttpError(401, 'Authentication required.', 'AUTH_REQUIRED'));
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      next(new HttpError(403, 'You do not have permission to perform this action.', 'FORBIDDEN'));
      return;
    }
    next();
  };
}
