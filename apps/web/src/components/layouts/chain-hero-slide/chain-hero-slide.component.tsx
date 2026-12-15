'use client';

import type { CSSProperties } from 'react';
import { useTranslations } from 'next-intl';
import { ArrowRightIcon, BuildingStorefrontIcon, SparklesIcon } from '@heroicons/react/20/solid';

import { Link } from '@/i18n/navigation';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';
import { logoPlateClass } from '@/utils/helpers/logo.helpers';

import { Skeleton } from '@smetka/ui';
import { BrandRibbon } from '@/components/lists/brand-ribbon/brand-ribbon.component';
import { ChainNewProducts } from '@/components/lists/chain-new-products/chain-new-products.component';
import { ChainHighlightList } from '@/components/lists/chain-highlight-list/chain-highlight-list.component';
import { highlightText } from '@/components/lists/chain-highlight-list/chain-highlight-list.helpers';
import { ChainPricePanel } from '@/components/layouts/chain-price-panel/chain-price-panel.component';
import { HighlightProductList } from '@/components/lists/highlight-product-list/highlight-product-list.component';

import type { IChainHeroSlideProps } from './chain-hero-slide.types';

// One chain's slide on the home hero, built to carry the chain: its own
// colour (chains.brand_color, as --chain; the theme's teal when unset) tints
// the card and draws the accent bar, the logo and name lead, the slide's top
// claim is the big number with buttons to its deals and the chain page, and
// beside it a panel on its colour with its price level against the other
// chains and this week's shelf price moves (ChainPricePanel), the current
// flyers a link at its foot. A paid place (heroPosition 1-3) says "Promoted". Below: the lead
// claim's products, the other highlight rows, then the brands sold there.
export const ChainHeroSlide = ({ slide, details, loadingDetails, eager }: IChainHeroSlideProps) => {
  const t = useTranslations('ChainHero');
  const th = useTranslations('Highlight');
  const localName = useLocalName();
  const { chain, flyers } = slide;
  const lead = details?.highlights?.[0];
  const leadText = lead
    ? highlightText(lead, th, localName({ mk: lead.departmentName, en: lead.departmentNameEn, sq: lead.departmentNameSq }))
    : undefined;
  const dealsHref = lead ? `/chains/${chain.slug}/${lead.departmentId}` : `/chains/${chain.slug}`;
  const hasPrices = Boolean(details?.priceLevel || details?.priceMoves);
  const accent = { '--chain': chain.brandColor ?? 'var(--color-teal)' } as CSSProperties;

  return (
    <article
      style={accent}
      className="relative isolate overflow-hidden border-y border-line sm:rounded-card sm:border-x bg-[color-mix(in_oklab,var(--chain)_7%,var(--color-background))]"
    >
      <div aria-hidden className="h-1.5 bg-(--chain)" />

      <div className="grid gap-6 p-5 sm:p-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)] lg:gap-10">
        <div className="flex min-w-0 flex-col gap-5">
          <div className="flex items-center gap-4">
            <Link
              href={`/chains/${chain.slug}`}
              aria-label={t('chainLink', { chain: chain.name })}
              className="shrink-0 rounded-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
            >
              {chain.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- external and API-served images, no next/image loader
                <img
                  src={resolveAssetUrl(chain.logoUrl)}
                  alt={t('logoAlt', { chain: chain.name })}
                  className={`size-20 rounded-card border border-line ${logoPlateClass(chain.logoOnDark)} object-contain p-2.5 shadow-lg shadow-ink/10 sm:size-24`}
                  loading={eager ? 'eager' : 'lazy'}
                />
              ) : (
                <span className="flex size-20 items-center justify-center rounded-card border border-line bg-surface text-2xl font-semibold sm:size-24">
                  {chain.name.slice(0, 1)}
                </span>
              )}
            </Link>
            <div className="min-w-0">
              {chain.heroPosition ? (
                <p className="mb-1 inline-flex items-center gap-1 rounded-chip border border-(--chain)/40 px-2 py-0.5 text-[11px] font-medium tracking-wide text-ink-2 uppercase">
                  <SparklesIcon aria-hidden className="size-3 text-(--chain)" />
                  {t('promoted')}
                </p>
              ) : null}
              <h2 className="truncate text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">{chain.name}</h2>
              {chain.storeCount || chain.productCount ? (
                <p className="mt-0.5 text-sm text-slate">
                  {[
                    chain.storeCount ? t('stores', { count: chain.storeCount }) : null,
                    chain.productCount ? t('products', { count: chain.productCount }) : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              ) : null}
            </div>
          </div>

          {loadingDetails && !lead ? (
            <div className="flex flex-col gap-2">
              <Skeleton className="h-3 w-48" />
              <Skeleton className="h-12 w-72 max-w-full" />
              <Skeleton className="h-3 w-56" />
            </div>
          ) : leadText ? (
            <div className="border-l-4 border-(--chain) pl-4">
              <p className="text-xs font-medium tracking-wide text-slate uppercase">{leadText.label}</p>
              <p className="mt-1 text-4xl leading-tight font-semibold tracking-tight text-balance text-foreground sm:text-5xl">
                {leadText.value}
              </p>
              {leadText.detail ? <p className="mt-1 text-sm text-ink-2">{leadText.detail}</p> : null}
            </div>
          ) : (
            <p className="text-lg text-ink-2">{t('fallbackLead', { chain: chain.name })}</p>
          )}

          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            <Link
              href={dealsHref}
              className={`inline-flex items-center justify-center gap-1 rounded-control bg-ink px-2 py-2.5 text-[13px] font-medium whitespace-nowrap text-paper sm:gap-1.5 sm:px-4 sm:text-sm ${lead ? '' : 'col-span-2'} transition-colors hover:bg-ink-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal`}
            >
              {lead ? t('viewDeals') : t('viewChain', { chain: chain.name })}
              <ArrowRightIcon aria-hidden className="size-4" />
            </Link>
            {lead ? (
              <Link
                href={`/chains/${chain.slug}`}
                className="inline-flex items-center justify-center gap-1 rounded-control border border-line bg-surface px-2 py-2.5 text-[13px] font-medium whitespace-nowrap text-foreground sm:gap-1.5 sm:px-4 sm:text-sm transition-colors hover:border-ink-2/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
              >
                <BuildingStorefrontIcon aria-hidden className="size-4 text-ink-2" />
                {t('storesAndOffers')}
              </Link>
            ) : null}
          </div>
        </div>

        <div
          className={`relative min-w-0 flex-col overflow-hidden rounded-card border border-line bg-surface ${
            hasPrices || loadingDetails || flyers?.length ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {/* one box on the chain's colour: its price level and this week's
              price moves, with the flyers as a link under them. Before the
              numbers load, a placeholder; a chain with no numbers shows its
              logo (from lg; on a phone the logo sits beside the name). */}
          <div aria-hidden className="absolute inset-0 bg-(--chain)/10" />
          {loadingDetails && !details ? (
            <div className="relative flex flex-col gap-3 p-5 sm:p-6">
              <Skeleton className="h-3 w-32" />
              <Skeleton className="h-9 w-56 max-w-full" />
              <Skeleton className="h-3 w-48" />
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-3 w-full" />
              ))}
            </div>
          ) : hasPrices ? (
            <ChainPricePanel
              chainSlug={chain.slug}
              priceLevel={details?.priceLevel}
              priceMoves={details?.priceMoves}
              flyers={flyers}
            />
          ) : (
            <>
              <div aria-hidden className="relative hidden min-h-64 flex-1 items-center justify-center lg:flex">
                {chain.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- external and API-served images, no next/image loader
                  <img
                    src={resolveAssetUrl(chain.logoUrl)}
                    alt=""
                    loading={eager ? 'eager' : 'lazy'}
                    className={`h-28 w-56 rounded-card p-5 ${logoPlateClass(chain.logoOnDark)} object-contain shadow-lg shadow-ink/10`}
                  />
                ) : null}
              </div>
              {flyers?.length ? <ChainPricePanel chainSlug={chain.slug} flyers={flyers} /> : null}
            </>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-6 border-t border-line px-5 py-6 max-sm:[--product-row-margin:-1.25rem] sm:px-8">
        {loadingDetails ? (
          <div className="-ml-3 flex overflow-hidden max-sm:-mr-5 max-sm:-ml-8">
            {Array.from({ length: 4 }, (_, i) => (
              <div key={i} className="shrink-0 basis-[88%] pl-3 sm:basis-1/3 lg:basis-1/4">
                <Skeleton className="h-40 rounded-card sm:h-80" />
              </div>
            ))}
          </div>
        ) : (
          <>
            {lead?.products.length ? <HighlightProductList products={lead.products} /> : null}
            {details && details.highlights.length > 1 ? (
              <div className="border-t border-line pt-6">
                <ChainHighlightList highlights={details.highlights.slice(1)} chainSlug={chain.slug} />
              </div>
            ) : null}
            <ChainNewProducts
              chainSlug={chain.slug}
              chainName={chain.name}
              enabled={Boolean(details)}
              className="border-t border-line pt-6"
            />
          </>
        )}
        {details?.brands?.length ? (
          <div className="border-t border-line pt-5">
            <p className="mb-3 text-xs font-medium tracking-wide text-slate uppercase">{t('brandsAt', { chain: chain.name })}</p>
            <BrandRibbon brands={details.brands} label={t('brandsAt', { chain: chain.name })} variant="inline" className="" />
          </div>
        ) : null}
      </div>
    </article>
  );
};
