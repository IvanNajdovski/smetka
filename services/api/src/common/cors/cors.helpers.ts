// Which websites a browser lets read the public API (dist/public). The site
// itself never needs CORS: the browser calls https://smetka.mk/api, which
// Next.js forwards to this container, so every call is same-origin. The list
// only stops other websites' scripts from reading the API through their
// visitors' browsers. It doesn't stop scrapers (curl ignores CORS; that's
// Cloudflare's rate limit, deploy/README.md) and doesn't affect the mobile
// app, which isn't a browser. Auth is a Bearer header, not a cookie, so
// there is no cross-site request with the user's login to guard against.
export const DEFAULT_CORS_ORIGINS = ['https://smetka.mk', 'https://www.smetka.mk'];

// CORS_ORIGINS: comma-separated origins, replacing the default when set.
export const corsOrigins = (value: string | undefined): string[] => {
  const origins = (value ?? '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  return origins.length ? origins : DEFAULT_CORS_ORIGINS;
};
