import type { IChainFlyer } from '@smetka/shared-types';

import { resolveAssetUrl } from './asset-url.helpers';

const R2_FLYER_PATH = '/flyers/';

/** where the viewer's pdf.js reads a flyer: an R2 copy through the site's
 *  own /flyer-files/ route (same origin, no CORS), anything older as is */
export const flyerPdfSrc = (pdfUrl: string): string => {
  const base = process.env.NEXT_PUBLIC_IMAGES_URL;
  if (base && pdfUrl.startsWith(`${base}${R2_FLYER_PATH}`)) {
    return `/flyer-files/${pdfUrl.slice(base.length + R2_FLYER_PATH.length)}`;
  }
  return resolveAssetUrl(pdfUrl);
};

/** a flyer opens in the site's viewer when we hold its PDF, else on the
 *  chain's own flipbook page (Ramstore), which opens in a new tab */
export const flyerHref = (flyer: IChainFlyer, chainSlug: string): { href: string; external: boolean } =>
  flyer.pdfUrl
    ? { href: `/chains/${chainSlug}/flyers/${flyer.id}`, external: false }
    : { href: flyer.viewerUrl, external: true };
