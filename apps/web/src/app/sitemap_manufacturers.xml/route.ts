import { serverApiClient } from '@/api/server-api-client';
import { routing } from '@/i18n/routing';
import { SITE_URL } from '@/utils/constants/site.constants';
import { localePath } from '@/utils/helpers/seo.helpers';

// the company (manufacturer) pages in their own sitemap file, listed in
// robots.ts next to /sitemap.xml: one <url> per company (the Macedonian
// URL) with the English and Albanian versions as hreflang alternates. Built
// per request like sitemap.ts; the API caches the list for an hour.
export const dynamic = 'force-dynamic';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export const GET = async (): Promise<Response> => {
  const { companies } = await serverApiClient.getSitemapEntries();
  const urls = (companies ?? []).map((id) => {
    const path = `/companies/${id}`;
    const alternates = routing.locales
      .map((l) => `<xhtml:link rel="alternate" hreflang="${l}" href="${esc(`${SITE_URL}${localePath(l, path)}`)}"/>`)
      .join('');
    return `<url><loc>${esc(`${SITE_URL}${localePath(routing.defaultLocale, path)}`)}</loc>${alternates}<changefreq>weekly</changefreq><priority>0.5</priority></url>`;
  });
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${urls.join('')}</urlset>\n`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
