'use client';

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import useEmblaCarousel from 'embla-carousel-react';
import Autoplay from 'embla-carousel-autoplay';

import { useLandingHeroChainsQuery, useLandingHeroQuery } from '@/api/queries/landing/landing.queries';
import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';
import { ownDragOnly } from '@/utils/helpers/carousel.helpers';
import { formatDay } from '@/utils/helpers/date.helpers';

import { Skeleton } from '@smetka/ui';
import { BrandRibbon } from '@/components/lists/brand-ribbon/brand-ribbon.component';
import { ChainHighlightList } from '@/components/lists/chain-highlight-list/chain-highlight-list.component';
import { FlyerList } from '@/components/lists/flyer-list/flyer-list.component';
import { ChainTabs } from '@/components/navigation/chain-tabs/chain-tabs.component';
import type { IChainTabsProgress } from '@/components/navigation/chain-tabs/chain-tabs.types';
import { logoPlateClass } from '@/utils/helpers/logo.helpers';

import { AUTOPLAY_INTERVAL_MS } from './chain-hero.constants';

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const prefersReducedMotion = () => window.matchMedia(REDUCED_MOTION_QUERY).matches;
const subscribeReducedMotion = (onChange: () => void) => {
  const query = window.matchMedia(REDUCED_MOTION_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
};

// the home page hero: one slide per chain on an Embla carousel (loops,
// swipes), picked by the chain tiles under it and moving on by itself until
// the visitor hovers or focuses inside it; reduced motion turns autoplay off
// and tab changes jump. Loads in two steps: GET /landing/hero/chains (fast)
// draws the tiles, the chain's photo blurred behind the card, its logo and
// current flyers over the card's top corners; GET /landing/hero then fills
// two highlight rows (the claim with "View all", its products on a carousel
// of their own) and the chain's own brand ribbon, with skeleton rows until
// it arrives. The all-brands ribbon is at the bottom of the page
// (brands-section).
export const ChainHero = () => {
  const t = useTranslations('ChainHero');
  const locale = useLocale();
  const { data: chains, isLoading } = useLandingHeroChainsQuery();
  const { data: hero, isLoading: heroLoading } = useLandingHeroQuery();
  const reducedMotion = useSyncExternalStore(subscribeReducedMotion, prefersReducedMotion, () => false);
  const plugins = useMemo(
    () => [
      Autoplay({
        delay: AUTOPLAY_INTERVAL_MS,
        active: !reducedMotion,
        stopOnInteraction: false,
        stopOnMouseEnter: true,
        stopOnFocusIn: true,
      }),
    ],
    [reducedMotion],
  );
  const [viewportRef, emblaApi] = useEmblaCarousel({ loop: true, watchDrag: ownDragOnly }, plugins);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [progress, setProgress] = useState<IChainTabsProgress | undefined>(undefined);

  // an API without /landing/hero/chains: the full hero carries the chains too
  const slides = useMemo(() => chains?.slides ?? hero?.slides ?? [], [chains, hero]);
  const details = useMemo(() => new Map((hero?.slides ?? []).map((s) => [s.chain.id, s])), [hero]);
  const day = chains?.day ?? hero?.day;
  const tabs = useMemo(
    () =>
      slides.map((s) => ({
        id: s.chain.id,
        label: s.chain.name,
        logoUrl: s.chain.logoUrl,
        logoOnDark: s.chain.logoOnDark,
        panelId: `chain-slide-${s.chain.slug}`,
      })),
    [slides],
  );

  const select = useCallback((index: number) => emblaApi?.scrollTo(index, reducedMotion), [emblaApi, reducedMotion]);

  // the selected tile's countdown follows the autoplay timer: it restarts
  // when the timer is set and holds while autoplay is paused
  useEffect(() => {
    if (!emblaApi || reducedMotion) return;
    const onTimerSet = () => {
      const remainingMs = emblaApi.plugins().autoplay?.timeUntilNext() ?? AUTOPLAY_INTERVAL_MS;
      setProgress((prev) => ({ key: (prev?.key ?? 0) + 1, remainingMs, intervalMs: AUTOPLAY_INTERVAL_MS, running: true }));
    };
    const onTimerStopped = () => setProgress((prev) => (prev ? { ...prev, running: false } : prev));
    emblaApi.on('autoplay:timerset', onTimerSet).on('autoplay:timerstopped', onTimerStopped);
    return () => {
      emblaApi.off('autoplay:timerset', onTimerSet).off('autoplay:timerstopped', onTimerStopped);
    };
  }, [emblaApi, reducedMotion]);

  // Embla owns the position; the tabs and the inert panels follow it
  useEffect(() => {
    if (!emblaApi) return;
    const onSelect = () => setSelectedIndex(emblaApi.selectedScrollSnap());
    emblaApi.on('select', onSelect).on('reInit', onSelect);
    return () => {
      emblaApi.off('select', onSelect).off('reInit', onSelect);
    };
  }, [emblaApi]);

  // the same shape as a loaded slide: the card with logo and flyers, two
  // highlight rows (claim + "View all", four product cards),
  // then the headline
  if (!slides.length && (isLoading || heroLoading)) {
    return (
      <section aria-busy="true" aria-label={t('loading')} className="mx-auto w-full max-w-6xl px-4 pt-2 pb-16 sm:px-6 lg:pt-6">
        <div className="pt-16">
          <div className="relative flex flex-col gap-6 rounded-card border border-line p-5 sm:p-8 sm:pt-28">
            <div className="flex items-center gap-4 sm:contents">
              <Skeleton className="size-30 -rotate-3 rounded-card sm:absolute sm:-top-12 sm:left-6 sm:size-36 xl:-left-12" />
              <Skeleton className="ml-auto h-24 w-18 rotate-6 sm:absolute sm:-top-12 sm:right-8 sm:h-28 sm:w-21 xl:-right-8" />
            </div>
            <div className="flex flex-col divide-y divide-line">
              {Array.from({ length: 2 }, (_, row) => (
                <div key={row} className="flex flex-col gap-4 py-6 first:pt-0 last:pb-0 md:flex-row md:items-start md:gap-6">
                  <div className="flex flex-col gap-2 md:w-56 md:pt-4">
                    <div className="flex flex-col gap-2 border-l-2 border-line pl-4">
                      <Skeleton className="h-3 w-40" />
                      <Skeleton className="h-7 w-48" />
                      <Skeleton className="h-3 w-32" />
                    </div>
                    <Skeleton className="mt-3 h-7 w-24 rounded-chip" />
                  </div>
                  <div className="-ml-3 flex min-w-0 flex-1 overflow-hidden">
                    {Array.from({ length: 4 }, (_, i) => (
                      <div key={i} className="shrink-0 basis-1/2 pl-3 sm:basis-1/3 lg:basis-1/4">
                        <Skeleton className="h-80 rounded-card" />
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="mt-6 flex gap-2 overflow-hidden py-1 sm:gap-3">
          {Array.from({ length: 9 }, (_, i) => (
            <Skeleton key={i} className="h-14 w-24 shrink-0 rounded-control sm:h-16 sm:w-28" />
          ))}
        </div>
        <div className="mt-12 flex flex-col items-center gap-2">
          <Skeleton className="h-9 w-96 max-w-full" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
      </section>
    );
  }
  if (!slides.length) return null;

  return (
    <section
      aria-roledescription="carousel"
      aria-label={t('label')}
      className="mx-auto w-full max-w-6xl px-4 pt-2 pb-16 sm:px-6 lg:pt-6"
    >
      {/* wide screens: the clip edge sits 48px past the card so the logo and flyers can hang over its sides */}
      <div ref={viewportRef} data-carousel className="overflow-hidden xl:-mx-12">
        <div className="flex touch-pan-y">
          {slides.map((slide, index) => {
            const isActive = index === selectedIndex;
            return (
              <div
                key={slide.chain.id}
                id={tabs[index].panelId}
                role="tabpanel"
                aria-labelledby={`${tabs[index].panelId}-tab`}
                aria-hidden={!isActive}
                inert={!isActive}
                className="min-w-0 shrink-0 grow-0 basis-full pt-16 xl:mr-8 xl:px-12"
              >
                {/* no overflow clip here: the logo and flyers hang out over the top corners */}
                <div className="relative isolate rounded-card border border-line">
                  <div aria-hidden className="absolute inset-0 -z-10 overflow-hidden rounded-card">
                    {slide.chain.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- external and API-served images, no next/image loader
                      <img
                        src={resolveAssetUrl(slide.chain.imageUrl)}
                        alt=""
                        className="absolute inset-0 h-full w-full scale-105 object-cover blur-[3px]"
                        loading={index === 0 ? 'eager' : 'lazy'}
                      />
                    ) : null}
                    {/* keeps the text side readable; the store shows through on the right */}
                    <div className="absolute inset-0 bg-linear-to-b from-background/95 via-background/85 to-background/70 lg:bg-linear-to-r lg:from-background/95 lg:via-background/85 lg:to-background/30" />
                  </div>

                  <div className="flex flex-col gap-6 p-5 sm:p-8 sm:pt-28">
                    {/* phones: logo and flyers in a row; sm+: they hang over the card's
                        top corners and this wrapper drops out of the layout */}
                    <div className="flex flex-wrap items-center gap-x-8 gap-y-4 sm:contents">
                      <h2 className="sr-only">{slide.chain.name}</h2>
                      {slide.chain.logoUrl ? (
                        <Link href={`/chains/${slide.chain.slug}`} aria-label={t('chainLink', { chain: slide.chain.name })} className="shrink-0 rounded-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal sm:absolute sm:-top-12 sm:left-6 sm:z-10 xl:-left-12">
                        {/* eslint-disable-next-line @next/next/no-img-element -- external and API-served images, no next/image loader */}
                        <img
                          src={resolveAssetUrl(slide.chain.logoUrl)}
                          alt={t('logoAlt', { chain: slide.chain.name })}
                          className={`size-30 shrink-0 -rotate-3 rounded-card border border-line ${logoPlateClass(slide.chain.logoOnDark)} object-contain p-3 shadow-xl shadow-ink/20 transition-transform hover:rotate-0 sm:size-36`}
                          loading={index === 0 ? 'eager' : 'lazy'}
                        />
                        </Link>
                      ) : (
                        <Link href={`/chains/${slide.chain.slug}`} className="text-4xl font-medium tracking-tight hover:text-teal">
                          {slide.chain.name}
                        </Link>
                      )}
                      {/* an API from before the flyer list sends none; show no flyers rather than crash */}
                      {slide.flyers?.length ? (
                        <div className="min-w-0 sm:absolute sm:-top-12 sm:right-6 sm:z-10 xl:-right-10">
                          <FlyerList flyers={slide.flyers} chainName={slide.chain.name} />
                        </div>
                      ) : null}
                    </div>

                    {heroLoading ? (
                      <HighlightRowsSkeleton />
                    ) : (
                      <ChainHighlightList highlights={details.get(slide.chain.id)?.highlights ?? []} chainSlug={slide.chain.slug} />
                    )}

                    {details.get(slide.chain.id)?.brands?.length ? (
                      <div className="border-t border-line pt-5">
                        <p className="mb-3 text-xs font-medium tracking-wide text-slate uppercase">
                          {t('brandsAt', { chain: slide.chain.name })}
                        </p>
                        <BrandRibbon
                          brands={details.get(slide.chain.id)?.brands ?? []}
                          label={t('brandsAt', { chain: slide.chain.name })}
                          variant="inline"
                          className=""
                        />
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="mt-6">
        <ChainTabs tabs={tabs} selectedIndex={selectedIndex} onSelect={select} progress={reducedMotion ? undefined : progress} />
      </div>

      <div className="mt-12 flex flex-col items-center gap-2 text-center">
        <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
          {t('headline')}
        </h1>
        {day ? (
          <p className="text-sm text-slate">{t('source', { day: formatDay(day, locale) })}</p>
        ) : null}
      </div>
    </section>
  );
};

// two highlight rows while GET /landing/hero is still on its way
const HighlightRowsSkeleton = () => {
  const t = useTranslations('ChainHero');
  return (
  <div aria-busy="true" aria-label={t('loadingHighlights')} className="flex flex-col divide-y divide-line">
    {Array.from({ length: 2 }, (_, row) => (
      <div key={row} className="flex flex-col gap-4 py-6 first:pt-0 last:pb-0 md:flex-row md:items-start md:gap-6">
        <div className="flex flex-col gap-2 md:w-56 md:pt-4">
          <div className="flex flex-col gap-2 border-l-2 border-line pl-4">
            <Skeleton className="h-3 w-40" />
            <Skeleton className="h-7 w-48" />
            <Skeleton className="h-3 w-32" />
          </div>
          <Skeleton className="mt-3 h-7 w-24 rounded-chip" />
        </div>
        <div className="-ml-3 flex min-w-0 flex-1 overflow-hidden">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="shrink-0 basis-1/2 pl-3 sm:basis-1/3 lg:basis-1/4">
              <Skeleton className="h-80 rounded-card" />
            </div>
          ))}
        </div>
      </div>
    ))}
  </div>
  );
};
