import { cache } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { TLocale } from '@/i18n/routing';
import { CollectionSlugEnum } from '@smetka/shared-types';

import { serverApiClient } from '@/api/server-api-client';
import { localName } from '@/utils/helpers/locale-name.helpers';
import { formatCount } from '@/utils/helpers/price.helpers';
import { breadcrumbJsonLd, jsonLdText, localeAlternates } from '@/utils/helpers/seo.helpers';

import { Header } from '@/components/layouts/header/header.component';
import { SiteFooter } from '@/components/layouts/site-footer/site-footer.component';
import { CollectionPage } from '@/components/layouts/collection-page/collection-page.component';

interface ICollectionRoutePageProps {
  params: Promise<{ locale: string; slug: string }>;
}

// re-rendered at most hourly; the API caches 10 minutes
export const revalidate = 3600;

const SLUGS = new Set<string>(Object.values(CollectionSlugEnum));

// an unknown slug is a 404. A collection out of season keeps its page (with
// today's products) for anyone who lands on it; only the site's own links
// (home strip, header, /collections) leave it out. An API that's down
// throws, so the error isn't cached as a 404
const loadCollection = cache(async (slug: string) => {
  if (!SLUGS.has(slug)) notFound();
  return serverApiClient.getCollectionPage(slug);
});

export const generateMetadata = async ({ params }: ICollectionRoutePageProps): Promise<Metadata> => {
  const { locale, slug } = await params;
  const t = await getTranslations({ locale: locale as TLocale, namespace: 'Collections' });
  const { collection } = await loadCollection(slug);
  const name = localName(locale as TLocale, collection.name);
  const title = t('pageMetaTitle', { name });
  const description = t('pageMetaDescription', {
    tagline: localName(locale as TLocale, collection.tagline),
    count: collection.total,
    countText: formatCount(collection.total, locale),
  });
  return { title, description, alternates: localeAlternates(locale, `/collections/${slug}`), openGraph: { title, description } };
};

// /collections/<slug>: one seasonal collection's products, every chain's price
const CollectionRoutePage = async ({ params }: ICollectionRoutePageProps) => {
  const { locale, slug } = await params;
  setRequestLocale(locale as TLocale);
  const [page, t] = await Promise.all([loadCollection(slug), getTranslations({ locale: locale as TLocale, namespace: 'Collections' })]);
  const jsonLd = breadcrumbJsonLd(locale, [
    { name: t('home'), path: '/' },
    { name: t('title'), path: '/collections' },
    { name: localName(locale as TLocale, page.collection.name), path: `/collections/${slug}` },
  ]);
  return (
    <>
      <Header />
      <main className="flex-1">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdText(jsonLd) }} />
        <CollectionPage slug={slug} initialPage={page} />
      </main>
      <SiteFooter />
    </>
  );
};

export default CollectionRoutePage;
