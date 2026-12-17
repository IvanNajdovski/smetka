import type { MetadataRoute } from 'next';

import { serverApiClient } from '@/api/server-api-client';
import { routing } from '@/i18n/routing';
import { SITE_URL } from '@/utils/constants/site.constants';
import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';
import { localePath } from '@/utils/helpers/seo.helpers';

// one entry per page (the Macedonian URL) with its English and Albanian
// versions as hreflang alternates, so the URL count stays one per page
const entry = (path: string, changeFrequency: 'daily' | 'weekly', priority: number, images?: string[]) => ({
  url: `${SITE_URL}${localePath(routing.defaultLocale, path)}`,
  changeFrequency,
  priority,
  // <image:image> entries: Google finds the photos (on img.smetka.mk) without
  // crawling each page first, and can show them in Images and as thumbnails
  ...(images?.length ? { images } : {}),
  alternates: {
    languages: Object.fromEntries(routing.locales.map((l) => [l, `${SITE_URL}${localePath(l, path)}`])),
  },
});

// built per request, not at build time: the image build has no API, so a
// prerendered file held only the home pages until its first revalidation
// (an hour after each deploy). The API caches its list for an hour. One file
// holds up to 50,000 URLs (Google's limit); split with generateSitemaps()
// once the product pages pass that.
export const dynamic = 'force-dynamic';

const sitemap = async (): Promise<MetadataRoute.Sitemap> => {
  const home: MetadataRoute.Sitemap = [
    entry('/', 'daily', 1),
    entry('/products', 'daily', 0.8), // each department's and subcategory's page: /sitemap_categories.xml
    entry('/chains', 'daily', 0.7), // each chain's page: /sitemap_chains.xml
    entry('/brands', 'weekly', 0.6), // each brand's page: /sitemap_brands.xml
    entry('/companies', 'weekly', 0.5), // each company's page: /sitemap_manufacturers.xml
    entry('/collections', 'weekly', 0.6),
    entry('/privacy', 'weekly', 0.2),
    entry('/terms', 'weekly', 0.2),
  ];
  // no fallback: with the API down the file fails and Google retries later,
  // rather than reading a sitemap without the product pages
  const [{ products, productImages }, collections] = await Promise.all([
    serverApiClient.getSitemapEntries(),
    serverApiClient.getCollections(),
  ]);
  return [
    ...home,
    // the collections in season: out of season their pages are 404s
    ...collections.items.filter((c) => c.active && c.total > 0).map((c) => entry(`/collections/${c.slug}`, 'daily', 0.6)),
    ...products.map((id) => {
      const image = productImages?.[id];
      return entry(`/products/${id}`, 'daily', 0.6, image ? [resolveAssetUrl(image)] : undefined);
    }),
  ];
};

export default sitemap;
