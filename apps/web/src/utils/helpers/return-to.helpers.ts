// After log in or sign up, back to the page the visitor came from: carried
// as ?next=<path> on /login and /signup. Only a path on this site counts
// ("/lists", "/products/x?tab=y"), never another host ("//evil.com",
// "/\\evil.com", "https://…"), and never the auth pages themselves; anything
// else goes home. Paths are without the locale prefix (next-intl's router
// adds it).

const AUTH_PAGES = /^\/(login|signup|forgot-password|reset-password|verify-email)(\/|\?|$)/;

export const safeReturnTo = (raw: string | null | undefined): string => {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return '/';
  if (AUTH_PAGES.test(raw)) return '/';
  return raw;
};

/** /login or /signup carrying the page to come back to (none for home) */
export const authHref = (page: '/login' | '/signup', returnTo: string | null | undefined): string => {
  const next = safeReturnTo(returnTo);
  return next === '/' ? page : `${page}?next=${encodeURIComponent(next)}`;
};
