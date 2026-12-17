import { cache } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { TLocale } from '@/i18n/routing';
import { ApiError } from '@smetka/api-client';
import type { IChainPage } from '@smetka/shared-types';

import { serverApiClient } from '@/api/server-api-client';
import { flyerPdfSrc } from '@/utils/helpers/flyer-url.helpers';
import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';
import { flyerLabel, flyerValidity } from '@/components/cards/flyer-card/flyer-card.helpers';

import { Header } from '@/components/layouts/header/header.component';
import { SiteFooter } from '@/components/layouts/site-footer/site-footer.component';
import { FlyerViewer } from '@/components/layouts/flyer-viewer/flyer-viewer.component';

interface IFlyerRoutePageProps {
  params: Promise<{ locale: string; slug: string; id: string }>;
}

// the chain's flyers change once a day
export const revalidate = 3600;

// the chain page's data holds its current flyers; an expired or unknown
// flyer, or one we hold no PDF of, is a 404 (the chain page links the rest
// to the chain's own viewer)
const loadChain = cache(async (slug: string): Promise<IChainPage | undefined> => {
  try {
    return await serverApiClient.getChainPage(slug);
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || e.status === 400)) notFound();
    return undefined;
  }
});

const findFlyer = (data: IChainPage | undefined, id: string) => data?.flyers.find((f) => f.id === id && f.pdfUrl);

export const generateMetadata = async ({ params }: IFlyerRoutePageProps): Promise<Metadata> => {
  const { locale, slug, id } = await params;
  const data = await loadChain(slug);
  const flyer = findFlyer(data, id);
  if (!data || !flyer) return {};
  const t = await getTranslations({ locale: locale as TLocale, namespace: 'FlyerViewer' });
  const tFlyer = await getTranslations({ locale: locale as TLocale, namespace: 'Flyer' });
  const chain = data.chain.name;
  const label = flyerLabel(flyer, tFlyer('fallbackLabel', { chain }));
  const validity = flyerValidity(flyer, tFlyer);
  return {
    title: t('metaTitle', { chain, label }),
    description: [t('metaDescription', { chain }), validity].filter(Boolean).join(' '),
    // a flyer lasts a week: the chain page is what search engines should keep
    robots: { index: false, follow: true },
    openGraph: { images: flyer.coverUrl ? [resolveAssetUrl(flyer.coverUrl)] : undefined },
  };
};

// a chain's flyer in the site's own PDF viewer: /chains/<slug>/flyers/<id>
const FlyerRoutePage = async ({ params }: IFlyerRoutePageProps) => {
  const { locale, slug, id } = await params;
  setRequestLocale(locale as TLocale);
  const data = await loadChain(slug);
  const flyer = findFlyer(data, id);
  if (!data || !flyer?.pdfUrl) notFound();
  const tFlyer = await getTranslations({ locale: locale as TLocale, namespace: 'Flyer' });
  const chain = data.chain.name;
  return (
    <>
      <Header />
      <main className="flex-1">
        <FlyerViewer
          pdfSrc={flyerPdfSrc(flyer.pdfUrl)}
          label={flyerLabel(flyer, tFlyer('fallbackLabel', { chain }))}
          validity={flyerValidity(flyer, tFlyer)}
          chainName={chain}
          chainSlug={slug}
          viewerUrl={flyer.viewerUrl}
        />
      </main>
      <SiteFooter />
    </>
  );
};

export default FlyerRoutePage;
