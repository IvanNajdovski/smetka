import type { MetadataRoute } from 'next';

import { routing } from '@/i18n/routing';
import { SITE_URL } from '@/utils/constants/site.constants';
import { localePath } from '@/utils/helpers/seo.helpers';

const PRIVATE = ['/login', '/signup', '/my-products', '/receipts', '/lists', '/notifications'];

// the public pages are open to crawlers; account pages aren't, in any
// language, and neither is the raw API the pages read (/api/*, rewritten to
// the api container)
const robots = (): MetadataRoute.Robots => ({
  rules: {
    userAgent: '*',
    allow: '/',
    disallow: ['/api/', ...routing.locales.flatMap((l) => PRIVATE.map((p) => localePath(l, p)))],
  },
  sitemap: [`${SITE_URL}/sitemap.xml`, `${SITE_URL}/sitemap_manufacturers.xml`, `${SITE_URL}/sitemap_chains.xml`, `${SITE_URL}/sitemap_brands.xml`, `${SITE_URL}/sitemap_categories.xml`, `${SITE_URL}/sitemap_collections.xml`],
});

export default robots;
