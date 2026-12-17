'use client';

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import useEmblaCarousel from 'embla-carousel-react';
import Autoplay from 'embla-carousel-autoplay';

import { useLandingHeroChainsQuery, useLandingHeroQuery } from '@/api/queries/landing/landing.queries';
import { ownDragOnly } from '@/utils/helpers/carousel.helpers';
import { formatDay } from '@/utils/helpers/date.helpers';

import { Skeleton } from '@smetka/ui';
import { ChainHeroSlide } from '@/components/layouts/chain-hero-slide/chain-hero-slide.component';
import { ChainTabs } from '@/components/navigation/chain-tabs/chain-tabs.component';
import { RequestChainButton } from '@/components/buttons/request-chain-button/request-chain-button.component';
import type { IChainTabsProgress } from '@/components/navigation/chain-tabs/chain-tabs.types';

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
// and tab changes jump. Each slide is a chain-hero-slide. Loads in two
// steps: GET /landing/hero/chains (fast) draws the tiles and each slide's
// top (logo, name, photo, flyers); GET /landing/hero then fills the lead
// claim, the highlight rows and the chain's brands. Paid places 1-3
// (chains.hero_position) come first and say "Promoted".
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
  // slides drawn in full: the shown one, its neighbours (the next swipe or
  // autoplay step) and any shown before. The rest stay empty frames: each
  // slide is a few thousand nodes and its own requests, and drawing every
  // chain at once blocked the main thread for seconds (Lighthouse, 2026-12-17)
  const [drawn, setDrawn] = useState<ReadonlySet<number>>(() => new Set([0]));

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

  // the row takes the shown slide's height, not the tallest chain's, so a
  // short slide leaves no gap above the chain tiles. Watched with a
  // ResizeObserver rather than Embla's AutoHeight plugin: a slide grows
  // after GET /landing/hero and the new-products query land, and AutoHeight
  // (measured on select only; Embla's own resize watch ignores height) kept
  // the first, short height and cut the rows off
  useEffect(() => {
    if (!emblaApi) return;
    const container = emblaApi.containerNode();
    let observer: ResizeObserver | undefined;
    const follow = () => {
      observer?.disconnect();
      const slide = emblaApi.slideNodes()[emblaApi.selectedScrollSnap()];
      if (!slide) return;
      observer = new ResizeObserver(() => {
        container.style.height = `${slide.offsetHeight}px`;
      });
      observer.observe(slide);
    };
    follow();
    emblaApi.on('select', follow).on('reInit', follow);
    return () => {
      observer?.disconnect();
      emblaApi.off('select', follow).off('reInit', follow);
      container.style.height = '';
    };
  }, [emblaApi]);

  // Embla owns the position; the tabs and the inert panels follow it
  useEffect(() => {
    if (!emblaApi) return;
    const onSelect = () => {
      const index = emblaApi.selectedScrollSnap();
      const count = emblaApi.slideNodes().length;
      setSelectedIndex(index);
      setDrawn((prev) => {
        const near = [index, (index + 1) % count, (index - 1 + count) % count];
        return near.every((i) => prev.has(i)) ? prev : new Set([...prev, ...near]);
      });
    };
    // at once too: Embla sends no 'select' on init, and a neighbour drawn
    // only as it slides in shifted the page (CLS 0.9)
    onSelect();
    emblaApi.on('select', onSelect).on('reInit', onSelect);
    return () => {
      emblaApi.off('select', onSelect).off('reInit', onSelect);
    };
  }, [emblaApi]);

  // the same shape as a loaded slide's top: logo and name, the lead claim
  // and buttons, the store photo; then the tiles and the headline
  if (!slides.length && (isLoading || heroLoading)) {
    return (
      <section aria-busy="true" aria-label={t('loading')} className="mx-auto w-full max-w-6xl pt-2 pb-16 sm:px-6 lg:pt-6">
        <div className="overflow-hidden border-y border-line sm:rounded-card sm:border-x">
          <div className="h-1.5 bg-line" />
          <div className="grid gap-6 p-5 sm:p-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)] lg:gap-10">
            <div className="flex flex-col gap-5">
              <div className="flex items-center gap-4">
                <Skeleton className="size-20 rounded-card sm:size-24" />
                <div className="flex flex-col gap-2">
                  <Skeleton className="h-7 w-40" />
                  <Skeleton className="h-4 w-56" />
                </div>
              </div>
              <Skeleton className="h-3 w-48" />
              <Skeleton className="h-12 w-72 max-w-full" />
              <Skeleton className="h-10 w-64 max-w-full rounded-control" />
            </div>
            <Skeleton className="min-h-48 rounded-card sm:min-h-64" />
          </div>
        </div>
        <div className="mt-6 flex gap-2 overflow-hidden px-4 py-1 sm:gap-3 sm:px-0">
          {Array.from({ length: 9 }, (_, i) => (
            <Skeleton key={i} className="h-14 w-24 shrink-0 rounded-control sm:h-16 sm:w-28" />
          ))}
        </div>
        <div className="mt-12 flex flex-col items-center gap-2 px-4 sm:px-0">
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
      className="mx-auto w-full max-w-6xl pt-2 pb-16 sm:px-6 lg:pt-6"
    >
      <div ref={viewportRef} data-carousel className="overflow-hidden">
        <div className="-ml-4 flex touch-pan-y items-start transition-[height] duration-300 motion-reduce:transition-none sm:ml-0">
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
                className="min-w-0 shrink-0 grow-0 basis-full pl-4 sm:pl-0 sm:pr-6"
              >
                {drawn.has(index) ? (
                  <ChainHeroSlide
                    slide={slide}
                    details={details.get(slide.chain.id)}
                    loadingDetails={heroLoading}
                    eager={index === 0}
                  />
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      <div className="mt-6 px-4 sm:px-0">
        <ChainTabs tabs={tabs} selectedIndex={selectedIndex} onSelect={select} progress={reducedMotion ? undefined : progress} />
        <div className="mt-3 flex justify-end">
          <RequestChainButton />
        </div>
      </div>

      <div className="mt-12 flex flex-col items-center gap-2 px-4 text-center sm:px-0">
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
