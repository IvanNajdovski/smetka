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

// every raster the API or the R2 upload stores has a small copy beside it,
// `<name>-thumb.webp` (logos 128 px, images and product photos 320 px).
// Only our own .webp files have one (a relative /uploads/ path, or a URL
// under NEXT_PUBLIC_IMAGES_URL once images are on R2): an SVG or any other
// external URL is returned as-is.
export const resolveThumbUrl = (url: string): string => {
  const imagesBase = process.env.NEXT_PUBLIC_IMAGES_URL;
  const isOurs = url.startsWith('/uploads/') || (!!imagesBase && url.startsWith(imagesBase));
  if (!isOurs || !url.endsWith('.webp') || url.endsWith('-thumb.webp')) return resolveAssetUrl(url);
  return resolveAssetUrl(url.replace(/\.webp$/, '-thumb.webp'));
};
