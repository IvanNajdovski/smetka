// the public site (apps/web), for "Public page" and "Back to site" links
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/$/, '');
