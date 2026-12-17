'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronLeftIcon, ChevronRightIcon } from '@heroicons/react/20/solid';

import { Link } from '@/i18n/navigation';
import { useCollectionsQuery } from '@/api/queries/landing/landing.queries';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';

import { CollectionCard } from '@/components/cards/collection-card/collection-card.component';
import { CHIP_ARROW_CLASS } from '@/components/navigation/filter-chip-row/filter-chip-row.constants';

import { SEASON_STRIP_EDGE_PX } from './season-strip.constants';

// the home page's "In season" strip, under the hero: the collections in
// season today with products in one sideways row, three in view on large
// screens (two on tablets, one and a bit on phones). The arrows beside the
// title move it a screenful at a time and show only when there's more that
// way; swipe and trackpad work too. The page renders it on the server (the
// query is in its dehydrated state); nothing in season, nothing shown
export const SeasonStrip = () => {
  const t = useTranslations('Collections');
  const tScroll = useTranslations('FilterChipRow');
  const localName = useLocalName();
  const { data } = useCollectionsQuery();
  const listRef = useRef<HTMLUListElement>(null);
  const [canScroll, setCanScroll] = useState({ left: false, right: false });
  const active = (data?.items ?? []).filter((c) => c.active && c.total > 0);

  const updateArrows = () => {
    const list = listRef.current;
    if (!list) return;
    const left = list.scrollLeft > SEASON_STRIP_EDGE_PX;
    const right = list.scrollLeft + list.clientWidth < list.scrollWidth - SEASON_STRIP_EDGE_PX;
    setCanScroll((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  };

  const scrollBy = (direction: 1 | -1) => {
    const list = listRef.current;
    list?.scrollBy({ left: direction * list.clientWidth, behavior: 'smooth' });
  };

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const observer = new ResizeObserver(updateArrows);
    observer.observe(list);
    return () => observer.disconnect();
  }, [active.length]);

  if (!active.length) return null;
  const season = active.find((c) => c.season)?.season;

  return (
    <section aria-labelledby="season-strip-title" className="mx-auto w-full max-w-6xl px-4 pt-10 sm:px-6">
      <div className="flex items-end justify-between gap-4">
        <div>
          {season ? <p className="text-xs font-semibold tracking-wider text-teal uppercase">{localName(season)}</p> : null}
          <h2 id="season-strip-title" className="mt-1 text-2xl font-semibold tracking-tight">
            {t('inSeason')}
          </h2>
        </div>
        <div className="flex items-center gap-3">
          <Link href="/collections" className="-my-1 py-1 text-sm font-medium text-teal hover:underline">
            {t('allCollections')} →
          </Link>
          {canScroll.left || canScroll.right ? (
            <div className="hidden gap-1.5 sm:flex">
              <button
                type="button"
                aria-label={tScroll('scrollLeft')}
                disabled={!canScroll.left}
                onClick={() => scrollBy(-1)}
                className={`${CHIP_ARROW_CLASS} disabled:pointer-events-none disabled:opacity-40`}
              >
                <ChevronLeftIcon aria-hidden className="size-4" />
              </button>
              <button
                type="button"
                aria-label={tScroll('scrollRight')}
                disabled={!canScroll.right}
                onClick={() => scrollBy(1)}
                className={`${CHIP_ARROW_CLASS} disabled:pointer-events-none disabled:opacity-40`}
              >
                <ChevronRightIcon aria-hidden className="size-4" />
              </button>
            </div>
          ) : null}
        </div>
      </div>
      <ul
        ref={listRef}
        onScroll={updateArrows}
        className="-mx-4 mt-5 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:none] sm:mx-0 sm:scroll-px-0 sm:gap-4 sm:px-0 [&::-webkit-scrollbar]:hidden"
      >
        {active.map((c) => (
          <li key={c.slug} className="w-[78%] shrink-0 snap-start sm:w-[calc((100%-1rem)/2)] lg:w-[calc((100%-2rem)/3)]">
            <CollectionCard collection={c} />
          </li>
        ))}
      </ul>
    </section>
  );
};
