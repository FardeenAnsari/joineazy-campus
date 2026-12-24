/**
 * Express application assembly (kept separate from localServer.ts for Supertest integration tests).
 */
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import { env } from './config/env.js';
import { pool } from './config/db.js';
import { HttpError } from './utils/httpError.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { coursesRouter } from './modules/courses/courses.routes.js';
import { studentsRouter } from './modules/students/students.routes.js';
import { groupsRouter } from './modules/groups/groups.routes.js';
import { assignmentsRouter } from './modules/assignments/assignments.routes.js';
import { submissionsRouter } from './modules/submissions/submissions.routes.js';
import { analyticsRouter } from './modules/analytics/analytics.routes.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

function isSameOrigin(origin: string, host?: string): boolean {
  if (!host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function createApp() {
  const app = express();

  // Trust the first proxy hop (Vercel / reverse proxy) so rate limiting sees the real client IP.
  app.set('trust proxy', 1);

  app.use(helmet());
  app.use(
    cors((req, callback) => {
      const origin = req.header('Origin');
      // Allow requests without Origin (curl/tests), same-origin browser writes on Vercel,
      // configured CORS_ORIGIN entries, or any local origin in development.
      if (
        !origin ||
        isSameOrigin(origin, req.header('Host')) ||
        env.corsOrigins.includes(origin) ||
        env.NODE_ENV === 'development'
      ) {
        callback(null, { origin: true, credentials: true });
        return;
      }
      callback(new HttpError(403, 'Origin not allowed by CORS policy.', 'CORS_FORBIDDEN'));
    })
  );

  if (env.NODE_ENV !== 'test') {
    app.use(morgan('dev'));
  }

  app.use(express.json({ limit: '256kb' }));

  // Throttle auth endpoints in non-test environments to slow brute-force attempts.
  if (env.NODE_ENV !== 'test') {
    const authLimiter = rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 60,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: { code: 'RATE_LIMITED', message: 'Too many authentication attempts. Try again shortly.' } },
    });
    app.use('/api/auth', authLimiter);
  }

  // Health check verifies live PostgreSQL connectivity for Docker and uptime probes.
  app.get('/api/health', async (_req, res) => {
    try {
      await pool.query('SELECT 1');
      res.json({ status: 'ok', database: 'connected', timestamp: new Date().toISOString() });
    } catch {
      res.status(503).json({ status: 'degraded', database: 'disconnected' });
    }
  });

  app.use('/api/auth', authRouter);
  app.use('/api/courses', coursesRouter);
  app.use('/api/students', studentsRouter);
  app.use('/api/groups', groupsRouter);
  app.use('/api/assignments', assignmentsRouter);
  app.use('/api/submissions', submissionsRouter);
  app.use('/api/analytics', analyticsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
