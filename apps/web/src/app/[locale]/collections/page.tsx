import { cache } from 'react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { TLocale } from '@/i18n/routing';
import type { ICollectionList } from '@smetka/shared-types';

import { serverApiClient } from '@/api/server-api-client';
import { localName } from '@/utils/helpers/locale-name.helpers';
import { breadcrumbJsonLd, itemListJsonLd, jsonLdText, localeAlternates } from '@/utils/helpers/seo.helpers';

import { Header } from '@/components/layouts/header/header.component';
import { SiteFooter } from '@/components/layouts/site-footer/site-footer.component';
import { CollectionDirectoryPage } from '@/components/layouts/collection-directory-page/collection-directory-page.component';

interface ICollectionsRoutePageProps {
  params: Promise<{ locale: string }>;
}

// re-rendered at most hourly (a season starts or ends on a day; the API caches 10 minutes)
export const revalidate = 3600;

// prerendered at build, where there's no API: then (or with the API down)
// the shell renders and the client fetches the list
const loadCollections = cache(async (): Promise<ICollectionList | undefined> => {
  try {
    return await serverApiClient.getCollections();
  } catch {
    return undefined;
  }
});

export const generateMetadata = async ({ params }: ICollectionsRoutePageProps): Promise<Metadata> => {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as TLocale, namespace: 'Collections' });
  const title = t('metaTitle');
  const description = t('metaDescription');
  return { title, description, alternates: localeAlternates(locale, '/collections'), openGraph: { title, description } };
};

// /collections: the seasonal collections, the ones in season first
const CollectionsRoutePage = async ({ params }: ICollectionsRoutePageProps) => {
  const { locale } = await params;
  setRequestLocale(locale as TLocale);
  const [list, t] = await Promise.all([loadCollections(), getTranslations({ locale: locale as TLocale, namespace: 'Collections' })]);
  const jsonLd = [
    breadcrumbJsonLd(locale, [
      { name: t('home'), path: '/' },
      { name: t('title'), path: '/collections' },
    ]),
    ...(list
      ? [
          itemListJsonLd(
            locale,
            t('title'),
            list.items
              .filter((c) => c.active && c.total > 0)
              .map((c) => ({ name: localName(locale as TLocale, c.name), path: `/collections/${c.slug}` })),
          ),
        ]
      : []),
  ];
  return (
    <>
      <Header />
      <main className="flex-1">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdText(jsonLd) }} />
        <CollectionDirectoryPage initialList={list} />
      </main>
      <SiteFooter />
    </>
  );
};

export default CollectionsRoutePage;
