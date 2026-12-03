import { cache } from 'react';
import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { TLocale } from '@/i18n/routing';
import { ApiError } from '@smetka/api-client';
import type { IProductPage } from '@smetka/shared-types';

import { serverApiClient } from '@/api/server-api-client';
import { localName } from '@/utils/helpers/locale-name.helpers';
import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';
import { jsonLdText, localeAlternates, localePath, productDescription, productJsonLd } from '@/utils/helpers/seo.helpers';

import { Header } from '@/components/layouts/header/header.component';
import { SiteFooter } from '@/components/layouts/site-footer/site-footer.component';
import { ProductPage } from '@/components/layouts/product-page/product-page.component';

interface IProductRoutePageProps {
  params: Promise<{ locale: string; id: string }>;
}

// re-rendered at most hourly: prices change once a day
export const revalidate = 3600;

// a product merged into another answers with a permanent (308) redirect to
// it, so saved links and Google's index follow the merge; none is a 404
const redirectMerged = async (locale: string, id: string): Promise<never> => {
  let target: string | undefined;
  try {
    target = (await serverApiClient.getProductRedirect(id)).goldProductId;
  } catch {
    target = undefined;
  }
  if (target) permanentRedirect(localePath(locale, `/products/${target}`));
  notFound();
};

// fetched once per request on the server (metadata and page share it); an
// unknown or unreleased product is a 404 (or a redirect, above), an API
// that's down renders the shell and the client retries
const loadProduct = cache(async (locale: string, id: string): Promise<IProductPage | undefined> => {
  try {
    return await serverApiClient.getProductPage(id);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return redirectMerged(locale, id);
    if (e instanceof ApiError && e.status === 400) notFound();
    return undefined;
  }
});

export const generateMetadata = async ({ params }: IProductRoutePageProps): Promise<Metadata> => {
  const { locale, id } = await params;
  const data = await loadProduct(locale, id);
  if (!data) return {};
  const t = await getTranslations({ locale: locale as TLocale, namespace: 'ProductMeta' });
  const title = localName(locale as TLocale, { mk: data.name, en: data.nameEn });
  const description = productDescription(data, locale as TLocale, t);
  return {
    title: t('title', { name: title }),
    description,
    alternates: localeAlternates(locale, `/products/${id}`),
    openGraph: { type: 'website', title, description, images: data.imageUrls.slice(0, 1).map(resolveAssetUrl) },
  };
};

// a product's page: /products/<gold product id>, opened from a card
const ProductRoutePage = async ({ params }: IProductRoutePageProps) => {
  const { locale, id } = await params;
  setRequestLocale(locale as TLocale);
  const data = await loadProduct(locale, id);
  const jsonLd = data ? productJsonLd(data, locale as TLocale) : null;
  return (
    <>
      <Header />
      <main className="flex-1">
        {jsonLd ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdText(jsonLd) }} /> : null}
        <ProductPage goldProductId={id} initialData={data} />
      </main>
      <SiteFooter />
    </>
  );
};

export default ProductRoutePage;
