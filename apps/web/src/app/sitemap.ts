import type { MetadataRoute } from 'next';

import { serverApiClient } from '@/api/server-api-client';
import { routing } from '@/i18n/routing';
import { SITE_URL } from '@/utils/constants/site.constants';
import { localePath } from '@/utils/helpers/seo.helpers';

// one entry per page (the Macedonian URL) with its English and Albanian
// versions as hreflang alternates, so the URL count stays one per page
const entry = (path: string, changeFrequency: 'daily' | 'weekly', priority: number) => ({
  url: `${SITE_URL}${localePath(routing.defaultLocale, path)}`,
  changeFrequency,
  priority,
  alternates: {
    languages: Object.fromEntries(routing.locales.map((l) => [l, `${SITE_URL}${localePath(l, path)}`])),
  },
});

// rebuilt at most hourly; one file holds up to 50,000 URLs (Google's limit),
// split with generateSitemaps() once the product pages pass that
export const revalidate = 3600;

const sitemap = async (): Promise<MetadataRoute.Sitemap> => {
  const home: MetadataRoute.Sitemap = [entry('/', 'daily', 1), entry('/privacy', 'weekly', 0.2), entry('/terms', 'weekly', 0.2)];
  try {
    const { products, brands, chains } = await serverApiClient.getSitemapEntries();
    return [
      ...home,
      ...chains.map((slug) => entry(`/chains/${slug}`, 'daily', 0.8)),
      ...products.map((id) => entry(`/products/${id}`, 'daily', 0.6)),
      ...brands.map((id) => entry(`/brands/${id}`, 'weekly', 0.5)),
    ];
  } catch {
    // the API is down: the home page only, rather than failing the file
    return home;
  }
};

export default sitemap;
