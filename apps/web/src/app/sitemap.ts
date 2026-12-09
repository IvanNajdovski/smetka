import type { MetadataRoute } from 'next';

import { serverApiClient } from '@/api/server-api-client';
import { routing } from '@/i18n/routing';
import { SITE_URL } from '@/utils/constants/site.constants';
import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';
import { categoryPath } from '@/utils/helpers/category-path.helpers';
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

// every department's and subcategory's page; with the rows unavailable the
// sitemap goes out without them rather than failing (the product, chain and
// brand pages matter more)
const categoryPaths = async (): Promise<string[]> => {
  try {
    const all = await serverApiClient.getLandingProductRows();
    const perDepartment = await Promise.all(
      all.rows.map(async (d) => {
        const subs = await serverApiClient.getLandingProductRows({ departmentId: d.category.id });
        return [categoryPath(d.category), ...subs.rows.map((s) => categoryPath(d.category, s.category))];
      }),
    );
    return perDepartment.flat();
  } catch {
    return [];
  }
};

const sitemap = async (): Promise<MetadataRoute.Sitemap> => {
  const home: MetadataRoute.Sitemap = [
    entry('/', 'daily', 1),
    entry('/products', 'daily', 0.8),
    entry('/chains', 'daily', 0.7),
    entry('/brands', 'weekly', 0.6),
    entry('/companies', 'weekly', 0.5),
    entry('/privacy', 'weekly', 0.2),
    entry('/terms', 'weekly', 0.2),
  ];
  // no fallback: with the API down the file fails and Google retries later,
  // rather than reading a sitemap without the product, chain and brand pages
  const [{ products, productImages, brands, chains, companies }, categories] = await Promise.all([serverApiClient.getSitemapEntries(), categoryPaths()]);
  return [
    ...home,
    ...categories.map((path) => entry(path, 'daily', 0.7)),
    ...chains.map((slug) => entry(`/chains/${slug}`, 'daily', 0.8)),
    ...products.map((id) => {
      const image = productImages?.[id];
      return entry(`/products/${id}`, 'daily', 0.6, image ? [resolveAssetUrl(image)] : undefined);
    }),
    ...brands.map((id) => entry(`/brands/${id}`, 'weekly', 0.5)),
    ...(companies ?? []).map((id) => entry(`/companies/${id}`, 'weekly', 0.5)),
  ];
};

export default sitemap;
