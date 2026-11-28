import { cache } from 'react';
import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';
import type { TLocale } from '@/i18n/routing';
import type { IChainDirectory } from '@smetka/shared-types';

import { serverApiClient } from '@/api/server-api-client';
import { localeAlternates } from '@/utils/helpers/seo.helpers';

import { Header } from '@/components/layouts/header/header.component';
import { SiteFooter } from '@/components/layouts/site-footer/site-footer.component';
import { ChainDirectoryPage } from '@/components/layouts/chain-directory-page/chain-directory-page.component';

interface IChainsRoutePageProps {
  params: Promise<{ locale: string }>;
}

// re-rendered at most hourly; the API caches the list for 10 minutes
export const revalidate = 3600;

// metadata and page share one fetch; an API that's down renders the shell
// and the client retries
const loadChains = cache(async (): Promise<IChainDirectory | undefined> => {
  try {
    return await serverApiClient.getChainDirectory();
  } catch {
    return undefined;
  }
});

export const generateMetadata = async ({ params }: IChainsRoutePageProps): Promise<Metadata> => {
  const { locale } = await params;
  const data = await loadChains();
  const stores = data?.chains.reduce((n, c) => n + c.stores.length, 0);
  const description = data
    ? `All ${data.chains.length} grocery chains and pharmacies in North Macedonia we compare, with their ${stores} stores by town.`
    : 'The grocery chains and pharmacies in North Macedonia we compare, with their stores by town.';
  return {
    title: 'Chains and their stores · Сметка',
    description,
    alternates: localeAlternates(locale, '/chains'),
    openGraph: { title: 'Chains and their stores', description },
  };
};

// /chains: every chain we compare, each with its stores by town
const ChainsRoutePage = async ({ params }: IChainsRoutePageProps) => {
  const { locale } = await params;
  setRequestLocale(locale as TLocale);
  const data = await loadChains();
  return (
    <>
      <Header />
      <main className="flex-1">
        <ChainDirectoryPage initialData={data} />
      </main>
      <SiteFooter />
    </>
  );
};

export default ChainsRoutePage;
