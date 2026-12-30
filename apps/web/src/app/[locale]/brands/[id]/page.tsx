import { cache } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { TLocale } from '@/i18n/routing';
import { ApiError } from '@smetka/api-client';
import type { IBrandPage } from '@smetka/shared-types';

import { serverApiClient } from '@/api/server-api-client';
import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';
import { localName } from '@/utils/helpers/locale-name.helpers';
import { brandDescription, brandJsonLd, jsonLdText, localeAlternates } from '@/utils/helpers/seo.helpers';

import { Header } from '@/components/layouts/header/header.component';
import { SiteFooter } from '@/components/layouts/site-footer/site-footer.component';
import { BrandPage } from '@/components/layouts/brand-page/brand-page.component';

interface IBrandRoutePageProps {
  params: Promise<{ locale: string; id: string }>;
}

// re-rendered at most hourly, like the API's brand page cache
export const revalidate = 3600;

// fetched once per request on the server (metadata and page share it); an
// unknown brand is a 404, an API that's down renders the shell and the
// client retries
const loadBrand = cache(async (id: string): Promise<IBrandPage | undefined> => {
  try {
    return await serverApiClient.getBrandPage(id);
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || e.status === 400)) notFound();
    return undefined;
  }
});

export const generateMetadata = async ({ params }: IBrandRoutePageProps): Promise<Metadata> => {
  const { locale, id } = await params;
  const data = await loadBrand(id);
  if (!data) return {};
  const t = await getTranslations({ locale: locale as TLocale, namespace: 'BrandMeta' });
  const title = localName(locale as TLocale, { mk: data.brand.name, en: data.brand.nameEn });
  const description = brandDescription(data, locale as TLocale, t);
  const image = data.brand.logoUrl ?? data.brand.imageUrl;
  return {
    title: t('title', { name: title }),
    description,
    alternates: localeAlternates(locale, `/brands/${id}`),
    // a brand with no released products has a thin page: kept out of search
    // (productCount is the day's priced ones, so it can be 0 for a day)
    robots: data.showcase?.length ? undefined : { index: false },
    openGraph: { title: t('heading', { name: title }), description, images: image ? [resolveAssetUrl(image)] : undefined },
  };
};

// a brand's page: /brands/<brand id>, opened from a card's brand or the ribbon
const BrandRoutePage = async ({ params }: IBrandRoutePageProps) => {
  const { locale, id } = await params;
  setRequestLocale(locale as TLocale);
  const data = await loadBrand(id);
  return (
    <>
      <Header />
      <main className="flex-1">
        {data ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdText(brandJsonLd(data, locale as TLocale)) }} /> : null}
        <BrandPage brandId={id} initialData={data} />
      </main>
      <SiteFooter />
    </>
  );
};

export default BrandRoutePage;
