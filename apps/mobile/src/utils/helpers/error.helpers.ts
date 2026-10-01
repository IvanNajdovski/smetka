import { ApiError } from '@smetka/api-client';
import type { ZodError } from 'zod';

// same shape as apps/web's error.helpers.ts
export class ErrorHelpers {
  static getApiErrorMessage(error: unknown, fallback: string): string {
    if (error instanceof ApiError) {
      const body = error.body as { message?: string | string[] } | undefined;
      if (typeof body?.message === 'string') return body.message;
      if (Array.isArray(body?.message) && body.message.length > 0) return body.message[0];
    }
    return fallback;
  }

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
