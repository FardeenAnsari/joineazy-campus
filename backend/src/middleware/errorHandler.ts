/**
 * Not-found and centralized error-handling middleware.
 * Maps PostgreSQL constraint errors to clean HTTP responses without leaking SQL details.
 */
import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';
import { HttpError } from '../utils/httpError.js';

export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(new HttpError(404, `Endpoint not found: ${req.method} ${req.path}`, 'NOT_FOUND'));
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof HttpError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
    });
    return;
  }

  // Handle body-parser errors cleanly instead of returning 500 with stack traces.
  const bodyErr = err as { type?: string; code?: string; detail?: string; message?: string };
  if (bodyErr?.type === 'entity.too.large') {
    res.status(413).json({
      error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body exceeds the 256 KB limit.' },
    });
    return;
  }
  if (bodyErr?.type === 'entity.parse.failed') {
    res.status(400).json({
      error: { code: 'INVALID_JSON', message: 'Request body contains malformed JSON.' },
    });
    return;
  }

  // Handle common PostgreSQL error codes cleanly.
  const pgErr = bodyErr;
  if (pgErr?.code === '23505') {
    res.status(409).json({
      error: { code: 'DUPLICATE_RECORD', message: 'A record with this unique value already exists.' },
    });
    return;
  }
  if (pgErr?.code === '22P02') {
    res.status(400).json({
      error: { code: 'INVALID_INPUT', message: 'Malformed identifier or input value.' },
    });
    return;
  }
  if (pgErr?.code === '23503') {
    res.status(400).json({
      error: { code: 'INVALID_REFERENCE', message: 'Referenced record does not exist.' },
    });
    return;
  }
  if (pgErr?.code === '23514') {
    res.status(409).json({
      error: { code: 'CONSTRAINT_VIOLATION', message: 'Operation violates a data integrity rule.' },
    });
    return;
  }

  console.error('[api] Unhandled error:', err);
  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: env.NODE_ENV === 'production' ? 'Unexpected server error.' : pgErr?.message ?? 'Unexpected server error.',
    },
  });
}
