import postgres from 'postgres';

const { PostgresError } = postgres;

const UNIQUE_VIOLATION = '23505';

// drizzle-orm wraps driver errors in its own DrizzleQueryError, with the
// underlying postgres.js PostgresError nested at `.cause` rather than
// thrown directly — see AuthService's original copy of this (now moved
// here so ReceiptsService can reuse it without duplicating the logic).
export function isUniqueViolation(error: unknown): boolean {
  const cause =
    error instanceof Error && error.cause instanceof Error ? error.cause : error;
  return cause instanceof PostgresError && cause.code === UNIQUE_VIOLATION;
}
