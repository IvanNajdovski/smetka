import { cache } from 'react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { TLocale } from '@/i18n/routing';
import type { ILandingProductRows } from '@smetka/shared-types';

import { serverApiClient } from '@/api/server-api-client';
import { categoryPath } from '@/utils/helpers/category-path.helpers';
import { localName } from '@/utils/helpers/locale-name.helpers';
import { breadcrumbJsonLd, itemListJsonLd, jsonLdText, localeAlternates } from '@/utils/helpers/seo.helpers';

import { Header } from '@/components/layouts/header/header.component';
import { SiteFooter } from '@/components/layouts/site-footer/site-footer.component';
import { ProductsPage } from '@/components/layouts/products-page/products-page.component';

interface IProductsRoutePageProps {
  params: Promise<{ locale: string }>;
}

// re-rendered at most hourly; the API caches the rows for 10 minutes
export const revalidate = 3600;

// the department rows; an API that's down renders the shell and the client retries
const loadRows = cache(async (): Promise<ILandingProductRows | undefined> => {
  try {
    return await serverApiClient.getLandingProductRows();
  } catch {
    return undefined;
  }
});

export const generateMetadata = async ({ params }: IProductsRoutePageProps): Promise<Metadata> => {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as TLocale, namespace: 'ProductsPage' });
  const title = t('metaTitle');
  const description = t('metaDescription');
  return {
    title,
    description,
    alternates: localeAlternates(locale, '/products'),
    openGraph: { title, description },
  };
};

// /products: every department as a row of products, chips and a search
const ProductsRoutePage = async ({ params }: IProductsRoutePageProps) => {
  const { locale } = await params;
  setRequestLocale(locale as TLocale);
  const rows = await loadRows();
  const t = await getTranslations({ locale: locale as TLocale, namespace: 'ProductsPage' });
  // the departments' own pages, which the rows' "View all" links lead to
  const jsonLd = [
    breadcrumbJsonLd(locale, [
      { name: t('breadcrumbHome'), path: '/' },
      { name: t('title'), path: '/products' },
    ]),
    ...(rows
      ? [
          itemListJsonLd(
            locale,
            t('title'),
            rows.rows.map((r) => ({
              name: localName(locale as TLocale, { mk: r.category.name, en: r.category.nameEn, sq: r.category.nameSq }),
              path: categoryPath(r.category),
            })),
          ),
        ]
      : []),
  ];
  return (
    <>
      <Header />
      <main className="flex-1">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdText(jsonLd) }} />
        <ProductsPage initialRows={rows} />
      </main>
      <SiteFooter />
    </>
  );
};

export default ProductsRoutePage;
