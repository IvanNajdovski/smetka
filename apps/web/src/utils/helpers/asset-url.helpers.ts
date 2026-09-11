import { DEFAULT_API_BASE_URL } from '@/utils/constants/api-client.constants';

// a brand's logoUrl is either a full external URL (services/ingest/
// brand_logos.py's automated favicon/og:image guess) or a relative
// /uploads/brands/* path (manually uploaded via the admin Brands page,
// served by services/api itself — see that service's main.ts) — this
// resolves only the relative case, leaving an already-absolute URL as-is.
export const resolveAssetUrl = (url: string): string => {
  if (/^https?:\/\//i.test(url)) return url;
  const base = process.env.NEXT_PUBLIC_API_URL ?? DEFAULT_API_BASE_URL;
  return `${base}${url}`;
};
