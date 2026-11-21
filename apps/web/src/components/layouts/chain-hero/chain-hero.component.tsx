'use client';

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import useEmblaCarousel from 'embla-carousel-react';
import Autoplay from 'embla-carousel-autoplay';

import { useLandingHeroQuery } from '@/api/queries/landing/landing.queries';
import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';
import { ownDragOnly } from '@/utils/helpers/carousel.helpers';
import { formatDay } from '@/utils/helpers/date.helpers';

import { Skeleton } from '@/components/indicators/skeleton/skeleton.component';
import { BrandRibbon } from '@/components/lists/brand-ribbon/brand-ribbon.component';
import { ChainHighlightList } from '@/components/lists/chain-highlight-list/chain-highlight-list.component';
import { FlyerList } from '@/components/lists/flyer-list/flyer-list.component';
import { ChainTabs } from '@/components/navigation/chain-tabs/chain-tabs.component';

import { AUTOPLAY_INTERVAL_MS } from './chain-hero.constants';

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const prefersReducedMotion = () => window.matchMedia(REDUCED_MOTION_QUERY).matches;
const subscribeReducedMotion = (onChange: () => void) => {
  const query = window.matchMedia(REDUCED_MOTION_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
};

// the home page hero: one slide per chain on an Embla carousel (loops,
// swipes), picked by the chain tabs and moving on by itself until the
// visitor hovers or focuses inside it; reduced motion turns autoplay off and
// tab changes jump. The chain's photo, blurred, behind the card; its logo
// (the name only for screen readers) and current flyers hang over the top
// corners, then up to three highlight rows: the claim on the left (with
// "View all" to every product the chain sells in that department) and its
// products on a carousel of their own. Under the headline, the brand ribbon.
export const ChainHero = () => {
  const { data, isLoading } = useLandingHeroQuery();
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

  const slides = useMemo(() => data?.slides ?? [], [data]);
  const tabs = useMemo(
    () => slides.map((s) => ({ id: s.chain.id, label: s.chain.name, panelId: `chain-slide-${s.chain.slug}` })),
    [slides],
  );

  const select = useCallback((index: number) => emblaApi?.scrollTo(index, reducedMotion), [emblaApi, reducedMotion]);

  // Embla owns the position; the tabs and the inert panels follow it
  useEffect(() => {
    if (!emblaApi) return;
    const onSelect = () => setSelectedIndex(emblaApi.selectedScrollSnap());
    emblaApi.on('select', onSelect).on('reInit', onSelect);
    return () => {
      emblaApi.off('select', onSelect).off('reInit', onSelect);
    };
  }, [emblaApi]);

  // the same shape as a loaded slide: the tabs, the card with logo and
  // flyers, three highlight rows (claim + "View all", four product cards),
  // then the headline
  if (isLoading) {
    return (
      <section aria-busy="true" aria-label="Loading this week at the chains" className="mx-auto w-full max-w-6xl px-4 pt-2 pb-16 sm:px-6 lg:pt-6">
        <div className="flex gap-8 border-b border-line pt-2 pb-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-5 w-16" />
          ))}
        </div>
        <div className="pt-14">
          <div className="relative flex flex-col gap-6 rounded-card border border-line p-5 sm:p-8 sm:pt-20">
            <div className="flex items-center gap-4 sm:contents">
              <Skeleton className="size-20 -rotate-3 rounded-card sm:absolute sm:-top-8 sm:left-6 sm:size-24 xl:-left-10" />
              <Skeleton className="ml-auto h-24 w-18 rotate-6 sm:absolute sm:-top-12 sm:right-8 sm:h-28 sm:w-21 xl:-right-8" />
            </div>
            <div className="flex flex-col divide-y divide-line">
              {Array.from({ length: 3 }, (_, row) => (
                <div key={row} className="flex flex-col gap-4 py-6 first:pt-0 last:pb-0 md:flex-row md:items-start md:gap-6">
                  <div className="flex flex-col gap-2 md:w-56 md:pt-4">
                    <div className="flex flex-col gap-2 border-l-2 border-line pl-4">
                      <Skeleton className="h-3 w-40" />
                      <Skeleton className="h-7 w-48" />
                      <Skeleton className="h-3 w-32" />
                    </div>
                    <Skeleton className="mt-3 h-7 w-24 rounded-full" />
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
      aria-label="This week at the big chains"
      className="mx-auto w-full max-w-6xl px-4 pt-2 pb-16 sm:px-6 lg:pt-6"
    >
      <div className="border-b border-line">
        <ChainTabs tabs={tabs} selectedIndex={selectedIndex} onSelect={select} />
      </div>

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
                className="min-w-0 shrink-0 grow-0 basis-full pt-14 xl:mr-8 xl:px-12"
              >
                {/* no overflow clip here: the flyer hangs out over the top edge */}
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

                  <div className="flex flex-col gap-6 p-5 sm:p-8 sm:pt-20">
                    {/* phones: logo and flyers in a row; sm+: they hang over the card's
                        top corners and this wrapper drops out of the layout */}
                    <div className="flex flex-wrap items-center gap-x-8 gap-y-4 sm:contents">
                      <h2 className="sr-only">{slide.chain.name}</h2>
                      {slide.chain.logoUrl ? (
                        <Link href={`/chains/${slide.chain.slug}`} aria-label={`${slide.chain.name}: stores and offers`} className="shrink-0 rounded-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal sm:absolute sm:-top-8 sm:left-6 sm:z-10 xl:-left-10">
                        {/* eslint-disable-next-line @next/next/no-img-element -- external and API-served images, no next/image loader */}
                        <img
                          src={resolveAssetUrl(slide.chain.logoUrl)}
                          alt={`${slide.chain.name} logo`}
                          className="size-20 shrink-0 -rotate-3 rounded-card border border-line bg-surface object-contain p-2 shadow-xl shadow-ink/20 transition-transform hover:rotate-0 sm:size-24"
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

                    <ChainHighlightList highlights={slide.highlights} chainSlug={slide.chain.slug} />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="mt-12 flex flex-col items-center gap-2 text-center">
        <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
          Know what your groceries actually cost.
        </h1>
        {data?.day ? (
          <p className="text-sm text-slate">Prices and promotions from the chains&apos; own lists, {formatDay(data.day)}</p>
        ) : null}
      </div>

      {/* an API from before the ribbon sends no brands */}
      <BrandRibbon brands={data?.brands ?? []} />
    </section>
  );
};
