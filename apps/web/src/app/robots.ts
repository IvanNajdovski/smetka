import type { MetadataRoute } from 'next';

import { SITE_URL } from '@/utils/constants/site.constants';

// the public pages are open to crawlers; accounts and the admin tools aren't
const robots = (): MetadataRoute.Robots => ({
  rules: { userAgent: '*', allow: '/', disallow: ['/admin', '/login', '/signup', '/my-products'] },
  sitemap: `${SITE_URL}/sitemap.xml`,
});

export default robots;
