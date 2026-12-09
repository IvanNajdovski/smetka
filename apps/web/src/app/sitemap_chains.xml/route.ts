import { serverApiClient } from '@/api/server-api-client';
import { routing } from '@/i18n/routing';
import { SITE_URL } from '@/utils/constants/site.constants';
import { localePath } from '@/utils/helpers/seo.helpers';

// the chain pages in their own sitemap file, listed in robots.ts next to
// /sitemap.xml: one <url> per chain and language (mk, en, sq), each naming
// all three versions plus mk as x-default, so Google reads every language's
// URL as its own entry. Built per request like sitemap.ts; the API caches
// the list for an hour.
export const dynamic = 'force-dynamic';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const href = (locale: string, path: string) => esc(`${SITE_URL}${localePath(locale, path)}`);

export const GET = async (): Promise<Response> => {
  const { chains } = await serverApiClient.getSitemapEntries();
  const urls = (chains ?? []).flatMap((slug) => {
    const path = `/chains/${slug}`;
    const alternates = [
      ...routing.locales.map((l) => `<xhtml:link rel="alternate" hreflang="${l}" href="${href(l, path)}"/>`),
      `<xhtml:link rel="alternate" hreflang="x-default" href="${href(routing.defaultLocale, path)}"/>`,
    ].join('');
    return routing.locales.map(
      (l) => `<url><loc>${href(l, path)}</loc>${alternates}<changefreq>daily</changefreq><priority>0.8</priority></url>`,
    );
  });
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${urls.join('')}</urlset>\n`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
