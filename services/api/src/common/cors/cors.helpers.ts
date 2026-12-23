// Which websites a browser lets read the public API (dist/public). The site
// calls https://smetka.mk/api, which Next.js forwards to this container: that
// is same-origin on smetka.mk, but cross-origin for a visitor on
// www.smetka.mk, whose browser then checks both lists below. The origins also
// stop other websites' scripts from reading the API through their
// visitors' browsers. It doesn't stop scrapers (curl ignores CORS; that's
// Cloudflare's rate limit, deploy/README.md) and doesn't affect the mobile
// app, which isn't a browser. Auth is a Bearer header, not a cookie, so
// there is no cross-site request with the user's login to guard against.
export const DEFAULT_CORS_ORIGINS = ['https://smetka.mk', 'https://www.smetka.mk'];

// Every method a public route uses. One left out works on smetka.mk and fails
// only on www (a missing PATCH once lost every saved-list edit there).
export const PUBLIC_CORS_METHODS = ['GET', 'HEAD', 'POST', 'PATCH', 'DELETE', 'OPTIONS'];

// CORS_ORIGINS: comma-separated origins, replacing the default when set.
export const corsOrigins = (value: string | undefined): string[] => {
  const origins = (value ?? '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  return origins.length ? origins : DEFAULT_CORS_ORIGINS;
};
