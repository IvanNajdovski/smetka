import { cache } from 'react';
import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';
import type { TLocale } from '@/i18n/routing';
import type { ILandingProductRows } from '@smetka/shared-types';

import { serverApiClient } from '@/api/server-api-client';
import { localeAlternates } from '@/utils/helpers/seo.helpers';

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
  const description =
    'Every product the chains in North Macedonia sell, by department, with each chain’s price today: find the cheapest.';
  return {
    title: 'Products and prices · Сметка',
    description,
    alternates: localeAlternates(locale, '/products'),
    openGraph: { title: 'Products and prices', description },
  };
};

// /products: every department as a row of products, chips and a search
const ProductsRoutePage = async ({ params }: IProductsRoutePageProps) => {
  const { locale } = await params;
  setRequestLocale(locale as TLocale);
  const rows = await loadRows();
  return (
    <>
      <Header />
      <main className="flex-1">
        <ProductsPage initialRows={rows} />
      </main>
      <SiteFooter />
    </>
  );
};

export default ProductsRoutePage;
