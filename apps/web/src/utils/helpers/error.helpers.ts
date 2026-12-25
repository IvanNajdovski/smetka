import { ApiError } from '@smetka/api-client';
import type { ZodError } from 'zod';

export class ErrorHelpers {
  static getApiErrorMessage(error: unknown, fallback: string): string {
    if (error instanceof ApiError) {
      const body = error.body as { message?: string | string[] } | undefined;
      if (typeof body?.message === 'string') return body.message;
      if (Array.isArray(body?.message) && body.message.length > 0) return body.message[0];
    }
    return fallback;
  }

  /** the API's machine-readable `code` for a refusal, when it sent one */
  static getApiErrorCode(error: unknown): string | undefined {
    const body = error instanceof ApiError ? (error.body as { code?: unknown } | undefined) : undefined;
    return typeof body?.code === 'string' ? body.code : undefined;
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

  /** the API says it doesn't exist (404, or an id it can't read): trying again won't help */
  static isMissing(error: unknown): boolean {
    return error instanceof ApiError && (error.status === 404 || error.status === 400);
  }
}
