'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronLeftIcon, ChevronRightIcon } from '@heroicons/react/20/solid';
import { FilterChip } from '@smetka/ui';

import { CHIP_ARROW_CLASS, CHIP_SCROLL_EDGE_PX, CHIP_SCROLL_STEP_SHARE } from './filter-chip-row.constants';
import type { IFilterChipRowProps } from './filter-chip-row.types';

// one line of filter chips that scrolls sideways (swipe, trackpad or the
// arrows). An arrow shows only at an end with more chips past it, over a fade
// into the page; the picked chip is scrolled into view. Used by every
// category/department filter on the public site.
export const FilterChipRow = ({ options, value, onChange, allLabel, label, className = '' }: IFilterChipRowProps) => {
  const t = useTranslations('FilterChipRow');
  const listRef = useRef<HTMLDivElement>(null);
  const [canScroll, setCanScroll] = useState({ left: false, right: false });

  const chips = allLabel ? [{ id: undefined, label: allLabel, count: undefined }, ...options] : options;

  const updateArrows = () => {
    const list = listRef.current;
    if (!list) return;
    const left = list.scrollLeft > CHIP_SCROLL_EDGE_PX;
    const right = list.scrollLeft + list.clientWidth < list.scrollWidth - CHIP_SCROLL_EDGE_PX;
    setCanScroll((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  };

  const scrollBy = (direction: 1 | -1) => {
    const list = listRef.current;
    list?.scrollBy({ left: direction * list.clientWidth * CHIP_SCROLL_STEP_SHARE, behavior: 'smooth' });
  };

  // the observer reports once on observe, so the arrows start right; the
  // chips can change width without the row changing (labels load, a filter
  // narrows the options), so watch them too
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const observer = new ResizeObserver(updateArrows);
    observer.observe(list);
    if (list.firstElementChild) observer.observe(list.firstElementChild);
    return () => observer.disconnect();
  }, [options.length]);

  // scroll the chip row only (scrollIntoView could scroll the page too)
  useEffect(() => {
    const list = listRef.current;
    const chip = list?.querySelector<HTMLElement>('[data-chip-selected]');
    if (!list || !chip) return;
    const start = chip.offsetLeft - list.offsetLeft;
    const end = start + chip.offsetWidth;
    if (start < list.scrollLeft) list.scrollTo({ left: start - 40, behavior: 'smooth' });
    else if (end > list.scrollLeft + list.clientWidth) list.scrollTo({ left: end - list.clientWidth + 40, behavior: 'smooth' });
  }, [value]);

  return (
    <div className={`relative ${className}`}>
      <div ref={listRef} onScroll={updateArrows} className="overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div role="group" aria-label={label} className="flex w-max gap-2 py-0.5">
          {chips.map((chip) => {
            const selected = chip.id === value;
            return (
              <span key={chip.id ?? '__all'} data-chip-selected={selected || undefined} className="shrink-0">
                <FilterChip label={chip.label} count={chip.count} checked={selected} onChange={() => onChange(chip.id)} />
              </span>
            );
          })}
        </div>
      </div>

      {canScroll.left ? (
        <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center bg-linear-to-r from-background from-60% to-transparent pr-8">
          <button type="button" aria-label={t('scrollLeft')} onClick={() => scrollBy(-1)} className={CHIP_ARROW_CLASS}>
            <ChevronLeftIcon aria-hidden className="size-4" />
          </button>
        </div>
      ) : null}
      {canScroll.right ? (
        <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center bg-linear-to-l from-background from-60% to-transparent pl-8">
          <button type="button" aria-label={t('scrollRight')} onClick={() => scrollBy(1)} className={CHIP_ARROW_CLASS}>
            <ChevronRightIcon aria-hidden className="size-4" />
          </button>
        </div>
      ) : null}
    </div>
  );
};
