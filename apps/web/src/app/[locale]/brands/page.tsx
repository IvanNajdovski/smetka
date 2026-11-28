import { cache } from 'react';
import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';
import type { TLocale } from '@/i18n/routing';
import type { ILandingBrandDirectory } from '@smetka/shared-types';

import { serverApiClient } from '@/api/server-api-client';
import { localeAlternates } from '@/utils/helpers/seo.helpers';

import { Header } from '@/components/layouts/header/header.component';
import { SiteFooter } from '@/components/layouts/site-footer/site-footer.component';
import { BrandDirectoryPage } from '@/components/layouts/brand-directory-page/brand-directory-page.component';
import { BRAND_DIRECTORY_PAGE_SIZE } from '@/api/queries/landing/landing.queries';

interface IBrandsRoutePageProps {
  params: Promise<{ locale: string }>;
}

// re-rendered at most hourly
export const revalidate = 3600;

// the first page, most products first; an API that's down renders the
// shell and the client retries
const loadBrands = cache(async (): Promise<ILandingBrandDirectory | undefined> => {
  try {
    return await serverApiClient.getLandingBrandDirectory({ page: 0, pageSize: BRAND_DIRECTORY_PAGE_SIZE });
  } catch {
    return undefined;
  }
});

export const generateMetadata = async ({ params }: IBrandsRoutePageProps): Promise<Metadata> => {
  const { locale } = await params;
  const data = await loadBrands();
  const description = data
    ? `${data.total} brands sold at the chains in North Macedonia: find a brand and compare its products' prices.`
    : 'The brands sold at the chains in North Macedonia: find a brand and compare its products’ prices.';
  return {
    title: 'Brands · Сметка',
    description,
    alternates: localeAlternates(locale, '/brands'),
    openGraph: { title: 'Brands', description },
  };
};

// /brands: every brand with a product on the site, searchable
const BrandsRoutePage = async ({ params }: IBrandsRoutePageProps) => {
  const { locale } = await params;
  setRequestLocale(locale as TLocale);
  const data = await loadBrands();
  return (
    <>
      <Header />
      <main className="flex-1">
        <BrandDirectoryPage initialPage={data} />
      </main>
      <SiteFooter />
    </>
  );
};

export default BrandsRoutePage;
