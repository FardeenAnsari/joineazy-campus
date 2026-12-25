/**
 * Pure unit tests for backend helpers, role redirect mapping, ETag hashing, and HttpError.
 */
import { describe, expect, it, vi } from 'vitest';
import type { Request, Response } from 'express';
import {
  asyncHandler,
  escapeLikePattern,
  generateGroupCode,
  generateStudentId,
  isSafeSubmissionUrl,
} from '../utils/helpers.js';
import { HttpError } from '../utils/httpError.js';
import { redirectToForRole } from '../modules/auth/auth.routes.js';
import { computeStatusEtag } from '../modules/submissions/submissions.service.js';

describe('backend pure utils', () => {
  it('generates valid readable group codes', () => {
    const code = generateGroupCode();
    expect(code).toMatch(/^GRP-[A-HJ-NP-Z2-9]{4}$/);
  });

  it('generates valid student IDs stamped with the current year', () => {
    const sid = generateStudentId();
    const year = new Date().getFullYear();
    expect(sid).toMatch(new RegExp(`^CS${year}-\\d{3}[0-9A-F]{2}$`));
  });

  it('allows only http and https URLs for OneDrive submission links', () => {
    expect(isSafeSubmissionUrl('https://onedrive.live.com/folder')).toBe(true);
    expect(isSafeSubmissionUrl('http://localhost:3000/file')).toBe(true);
    expect(isSafeSubmissionUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeSubmissionUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeSubmissionUrl('not-a-url')).toBe(false);
  });

  it('escapes SQL LIKE wildcard characters safely', () => {
    expect(escapeLikePattern('50%_test\\path')).toBe('50\\%\\_test\\\\path');
  });

  it('forwards rejected async handler promises to next(err)', async () => {
    const boom = new Error('boom');
    const next = vi.fn();
    const handler = asyncHandler(async () => {
      throw boom;
    });
    handler({} as Request, {} as Response, next);
    await new Promise((r) => setImmediate(r));
    expect(next).toHaveBeenCalledWith(boom);
  });

  it('maps database roles strictly to server redirect targets', () => {
    expect(redirectToForRole('student')).toBe('/student');
    expect(redirectToForRole('admin')).toBe('/professor');
  });

  it('produces deterministic ETags that change whenever submission state mutates', () => {
    const base = {
      id: 'asgn-1',
      status: 'submitted' as const,
      submittedAt: '2026-12-24T10:00:00.000Z',
      acknowledgedAt: null,
      leaderId: 'leader-1',
      memberCount: 3,
    };
    const e1 = computeStatusEtag(base);
    const e2 = computeStatusEtag(base);
    const e3 = computeStatusEtag({
      ...base,
      status: 'acknowledged',
      acknowledgedAt: '2026-12-24T11:00:00.000Z',
    });
    expect(e1).toBe(e2);
    expect(e1).toMatch(/^"[0-9a-f]{16}"$/);
    expect(e3).not.toBe(e1);
  });

  it('constructs HttpError with stable status, code, and message', () => {
    const err = new HttpError(403, 'Denied.', 'FORBIDDEN');
    expect(err.statusCode).toBe(403);
    expect(err.code).toBe('FORBIDDEN');
    expect(err.message).toBe('Denied.');
    expect(err).toBeInstanceOf(Error);
  });
});
