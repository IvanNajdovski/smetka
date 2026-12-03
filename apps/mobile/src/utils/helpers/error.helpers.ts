import { ApiError } from '@smetka/api-client';
import type { ZodError } from 'zod';

// same shape as apps/web's error.helpers.ts
export class ErrorHelpers {
  static getFieldErrors<TFieldName extends string>(
    error: ZodError,
  ): Partial<Record<TFieldName, string>> {
    const fieldErrors: Partial<Record<TFieldName, string>> = {};
    for (const issue of error.issues) {
      const key = issue.path[0] as TFieldName | undefined;
      if (key && !fieldErrors[key]) {
        fieldErrors[key] = issue.message;
      }
    }
    return fieldErrors;
  }

  static isUnauthorized(error: unknown): boolean {
    return error instanceof ApiError && error.status === 401;
  }
}
