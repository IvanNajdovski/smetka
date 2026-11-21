import type { MetadataRoute } from 'next';

import { serverApiClient } from '@/api/server-api-client';
import { SITE_URL } from '@/utils/constants/site.constants';

// rebuilt at most hourly; one file holds up to 50,000 URLs (Google's limit),
// split with generateSitemaps() once the product pages pass that
export const revalidate = 3600;

const sitemap = async (): Promise<MetadataRoute.Sitemap> => {
  const home: MetadataRoute.Sitemap = [{ url: SITE_URL, changeFrequency: 'daily', priority: 1 }];
  try {
    const { products, brands, chains } = await serverApiClient.getSitemapEntries();
    return [
      ...home,
      ...chains.map((slug) => ({ url: `${SITE_URL}/chains/${slug}`, changeFrequency: 'daily' as const, priority: 0.8 })),
      ...products.map((id) => ({ url: `${SITE_URL}/products/${id}`, changeFrequency: 'daily' as const, priority: 0.6 })),
      ...brands.map((id) => ({ url: `${SITE_URL}/brands/${id}`, changeFrequency: 'weekly' as const, priority: 0.5 })),
    ];
  } catch {
    // the API is down: the home page only, rather than failing the file
    return home;
  }
};

export default sitemap;
