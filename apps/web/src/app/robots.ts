import type { MetadataRoute } from 'next';

import { routing } from '@/i18n/routing';
import { SITE_URL } from '@/utils/constants/site.constants';
import { localePath } from '@/utils/helpers/seo.helpers';

const PRIVATE = ['/login', '/signup', '/my-products'];

// the public pages are open to crawlers; account pages aren't, in any language
const robots = (): MetadataRoute.Robots => ({
  rules: { userAgent: '*', allow: '/', disallow: routing.locales.flatMap((l) => PRIVATE.map((p) => localePath(l, p))) },
  sitemap: `${SITE_URL}/sitemap.xml`,
});

export default robots;
