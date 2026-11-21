import { cache } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ApiError } from '@smetka/api-client';
import type { IChainPage } from '@smetka/shared-types';

import { serverApiClient } from '@/api/server-api-client';
import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';

import { Header } from '@/components/layouts/header/header.component';
import { ChainPage } from '@/components/layouts/chain-page/chain-page.component';

interface IChainRoutePageProps {
  params: Promise<{ slug: string }>;
}

// re-rendered at most hourly: the highlights change once a day
export const revalidate = 3600;

// fetched once per request (metadata and page share it) on the server so the page arrives filled in; a missing chain is a
// 404, an API that's down renders the page shell and the client retries
const loadChain = cache(async (slug: string): Promise<IChainPage | undefined> => {
  try {
    return await serverApiClient.getChainPage(slug);
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || e.status === 400)) notFound();
    return undefined;
  }
});

export const generateMetadata = async ({ params }: IChainRoutePageProps): Promise<Metadata> => {
  const { slug } = await params;
  const data = await loadChain(slug);
  if (!data) return {};
  const name = data.chain.name;
  const towns = data.cities.length;
  const description = `${name} in North Macedonia: ${data.stores.length} stores${towns ? ` in ${towns} towns` : ''}, today's promotions and where its prices are below the market.`;
  return {
    title: `${name}: stores, promotions and prices · Сметка`,
    description,
    alternates: { canonical: `/chains/${slug}` },
    openGraph: { title: name, description, images: data.chain.logoUrl ? [resolveAssetUrl(data.chain.logoUrl)] : undefined },
  };
};

// a chain's page: /chains/<slug>, opened from its logo
const ChainRoutePage = async ({ params }: IChainRoutePageProps) => {
  const { slug } = await params;
  const data = await loadChain(slug);
  return (
    <>
      <Header />
      <main className="flex-1">
        <ChainPage chainSlug={slug} initialData={data} />
      </main>
    </>
  );
};

export default ChainRoutePage;
