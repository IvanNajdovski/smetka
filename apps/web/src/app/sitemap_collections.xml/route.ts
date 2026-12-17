import { serverApiClient } from '@/api/server-api-client';
import { routing } from '@/i18n/routing';
import { SITE_URL } from '@/utils/constants/site.constants';
import { localePath } from '@/utils/helpers/seo.helpers';

// the seasonal collections in their own sitemap file, listed in robots.ts:
// /collections and every collection page, one <url> per language with all
// three versions plus mk as x-default. Out of season a page still answers
// (today's products, "back on …"), it's only unlinked on the site, so it
// stays listed at a lower priority. Built per request (the API caches the
// list 10 minutes): the day a season starts its collection's priority goes
// up and <lastmod> becomes that day, which tells search engines to fetch
// the page again.
export const dynamic = 'force-dynamic';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const href = (locale: string, path: string) => esc(`${SITE_URL}${localePath(locale, path)}`);

const entries = (path: string, lastmod: string | undefined, priority: number) => {
  const alternates = [
    ...routing.locales.map((l) => `<xhtml:link rel="alternate" hreflang="${l}" href="${href(l, path)}"/>`),
    `<xhtml:link rel="alternate" hreflang="x-default" href="${href(routing.defaultLocale, path)}"/>`,
  ].join('');
  return routing.locales.map(
    (l) =>
      `<url><loc>${href(l, path)}</loc>${alternates}${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}<changefreq>daily</changefreq><priority>${priority}</priority></url>`,
  );
};

export const GET = async (): Promise<Response> => {
  // no fallback: with the API down the file fails and Google retries later
  const { items } = await serverApiClient.getCollections();
  const inSeason = items.filter((c) => c.active && c.total > 0);
  const latestStart = inSeason.map((c) => c.startsOn).filter((d): d is string => Boolean(d)).sort().at(-1);
  const urls = [
    ...entries('/collections', latestStart, 0.6),
    ...items.flatMap((c) =>
      c.active && c.total > 0 ? entries(`/collections/${c.slug}`, c.startsOn, 0.6) : entries(`/collections/${c.slug}`, undefined, 0.3),
    ),
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${urls.join('')}</urlset>\n`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
