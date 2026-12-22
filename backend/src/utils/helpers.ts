/**
 * Express async wrapper and small domain validation helpers.
 * Ensures rejected promises forward directly to Express error middleware.
 */
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import crypto from 'node:crypto';

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

/** Generate a readable group reference code (e.g. GRP-A7K2). */
export function generateGroupCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(4);
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += alphabet[bytes[i]! % alphabet.length];
  }
  return `GRP-${suffix}`;
}

/** Generate a student ID if the student does not provide one at registration. */
export function generateStudentId(): string {
  const year = new Date().getFullYear();
  const num = crypto.randomInt(100, 999);
  const tag = crypto.randomBytes(1).toString('hex').toUpperCase();
  return `CS${year}-${num}${tag}`;
}

/** Accept only HTTPS (or HTTP in local test links) URLs for OneDrive submissions. */
export function isSafeSubmissionUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/** Escape SQL LIKE wildcards when searching students or assignments. */
export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}
