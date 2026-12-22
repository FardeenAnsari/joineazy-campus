/**
 * Zod request validation middleware.
 * Validates params, query, and body once before handlers execute.
 */
import type { NextFunction, Request, Response } from 'express';
import { type ZodTypeAny, z } from 'zod';
import { HttpError } from '../utils/httpError.js';

interface SchemaParts {
  body?: ZodTypeAny;
  params?: ZodTypeAny;
  query?: ZodTypeAny;
}

export function validate(schemas: SchemaParts) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const errors: Record<string, string[]> = {};

    for (const part of ['params', 'query', 'body'] as const) {
      const schema = schemas[part];
      if (!schema) continue;
      const result = schema.safeParse(req[part]);
      if (!result.success) {
        for (const issue of result.error.issues) {
          const key = issue.path.length > 0 ? `${part}.${issue.path.join('.')}` : part;
          errors[key] = errors[key] ?? [];
          errors[key]!.push(issue.message);
        }
      } else {
        // Assign parsed/coerced values back onto req safely.
        req[part] = result.data;
      }
    }

    if (Object.keys(errors).length > 0) {
      next(new HttpError(400, 'Please check the highlighted fields.', 'VALIDATION_ERROR', errors));
      return;
    }

    next();
  };
}

export const uuidParamSchema = z.object({
  id: z.string().uuid('Invalid identifier format.'),
});
