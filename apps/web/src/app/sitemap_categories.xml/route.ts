import { serverApiClient } from '@/api/server-api-client';
import { routing } from '@/i18n/routing';
import { SITE_URL } from '@/utils/constants/site.constants';
import { categoryPath } from '@/utils/helpers/category-path.helpers';
import { localePath } from '@/utils/helpers/seo.helpers';

// the department and subcategory pages in their own sitemap file, listed in
// robots.ts next to /sitemap.xml: one <url> per page and language (mk, en,
// sq), each naming all three versions plus mk as x-default, as
// sitemap_chains.xml does. Departments first, each followed by its
// subcategories. Built per request; the API caches the rows. Unlike the
// main sitemap this file fails when the API does, and Google retries later.
export const dynamic = 'force-dynamic';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const href = (locale: string, path: string) => esc(`${SITE_URL}${localePath(locale, path)}`);

const categoryPaths = async (): Promise<{ path: string; priority: number }[]> => {
  const all = await serverApiClient.getLandingProductRows();
  const perDepartment = await Promise.all(
    all.rows.map(async (d) => {
      const subs = await serverApiClient.getLandingProductRows({ departmentId: d.category.id });
      return [
        { path: categoryPath(d.category), priority: 0.7 },
        ...subs.rows.map((s) => ({ path: categoryPath(d.category, s.category), priority: 0.6 })),
      ];
    }),
  );
  return perDepartment.flat();
};

export const GET = async (): Promise<Response> => {
  const pages = await categoryPaths();
  const urls = pages.flatMap(({ path, priority }) => {
    const alternates = [
      ...routing.locales.map((l) => `<xhtml:link rel="alternate" hreflang="${l}" href="${href(l, path)}"/>`),
      `<xhtml:link rel="alternate" hreflang="x-default" href="${href(routing.defaultLocale, path)}"/>`,
    ].join('');
    return routing.locales.map(
      (l) => `<url><loc>${href(l, path)}</loc>${alternates}<changefreq>daily</changefreq><priority>${priority}</priority></url>`,
    );
  });
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${urls.join('')}</urlset>\n`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
