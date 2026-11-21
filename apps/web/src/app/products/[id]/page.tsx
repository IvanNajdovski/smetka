import { cache } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ApiError } from '@smetka/api-client';
import type { IProductPage } from '@smetka/shared-types';

import { serverApiClient } from '@/api/server-api-client';
import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';
import { bilingualName, jsonLdText, productDescription, productJsonLd } from '@/utils/helpers/seo.helpers';

import { Header } from '@/components/layouts/header/header.component';
import { ProductPage } from '@/components/layouts/product-page/product-page.component';

interface IProductRoutePageProps {
  params: Promise<{ id: string }>;
}

// re-rendered at most hourly: prices change once a day
export const revalidate = 3600;

// fetched once per request on the server (metadata and page share it); an
// unknown or unreleased product is a 404, an API that's down renders the
// shell and the client retries
const loadProduct = cache(async (id: string): Promise<IProductPage | undefined> => {
  try {
    return await serverApiClient.getProductPage(id);
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || e.status === 400)) notFound();
    return undefined;
  }
});

export const generateMetadata = async ({ params }: IProductRoutePageProps): Promise<Metadata> => {
  const { id } = await params;
  const data = await loadProduct(id);
  if (!data) return {};
  const title = bilingualName(data.name, data.nameEn);
  const description = productDescription(data);
  return {
    title: `${title}: prices · Сметка`,
    description,
    alternates: { canonical: `/products/${id}` },
    openGraph: { type: 'website', title, description, images: data.imageUrls.slice(0, 1).map(resolveAssetUrl) },
  };
};

// a product's page: /products/<gold product id>, opened from a card
const ProductRoutePage = async ({ params }: IProductRoutePageProps) => {
  const { id } = await params;
  const data = await loadProduct(id);
  return (
    <>
      <Header />
      <main className="flex-1">
        {data ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdText(productJsonLd(data)) }} /> : null}
        <ProductPage goldProductId={id} initialData={data} />
      </main>
    </>
  );
};

export default ProductRoutePage;
