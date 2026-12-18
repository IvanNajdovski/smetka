'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronLeftIcon, ChevronRightIcon } from '@heroicons/react/20/solid';

import {
  CHIP_ARROW_CLASS,
  CHIP_SCROLL_EDGE_PX,
  CHIP_SCROLL_STEP_SHARE,
} from '@/components/navigation/filter-chip-row/filter-chip-row.constants';

import type { IScrollRowProps } from './scroll-row.types';

// any single line of items that moves sideways on its arrows (and on swipe
// or trackpad), like the category and town chips: an arrow shows only at an
// end with more past it, over a fade into the background
export const ScrollRow = ({ children, label, currentPath, fadeClass = 'from-surface', className = '' }: IScrollRowProps) => {
  const t = useTranslations('FilterChipRow');
  const listRef = useRef<HTMLDivElement>(null);
  const [canScroll, setCanScroll] = useState({ left: false, right: false });

  const updateArrows = () => {
    const list = listRef.current;
    if (!list) return;
    const left = list.scrollLeft > CHIP_SCROLL_EDGE_PX;
    const right = list.scrollLeft + list.clientWidth < list.scrollWidth - CHIP_SCROLL_EDGE_PX;
    setCanScroll((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  };

  useEffect(() => {
    const list = listRef.current;
    if (!currentPath || !list) return;
    const active = list.querySelector<HTMLElement>('[aria-current="page"]');
    if (active) list.scrollLeft = active.offsetLeft - (list.clientWidth - active.offsetWidth) / 2;
  }, [currentPath]);

  const scrollBy = (direction: 1 | -1) => {
    const list = listRef.current;
    list?.scrollBy({ left: direction * list.clientWidth * CHIP_SCROLL_STEP_SHARE, behavior: 'smooth' });
  };

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const observer = new ResizeObserver(updateArrows);
    observer.observe(list);
    if (list.firstElementChild) observer.observe(list.firstElementChild);
    return () => observer.disconnect();
  }, []);

  return (
    <div className={`relative ${className}`}>
      <div ref={listRef} onScroll={updateArrows} className="relative scroll-px-12 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <ul aria-label={label} className="flex w-max gap-2">
          {children}
        </ul>
      </div>
      {canScroll.left ? (
        <div className={`pointer-events-none absolute inset-y-0 left-0 flex items-center bg-linear-to-r ${fadeClass} from-60% to-transparent pr-6`}>
          <button type="button" aria-label={t('scrollLeft')} onClick={() => scrollBy(-1)} className={CHIP_ARROW_CLASS}>
            <ChevronLeftIcon aria-hidden className="size-4" />
          </button>
        </div>
      ) : null}
      {canScroll.right ? (
        <div className={`pointer-events-none absolute inset-y-0 right-0 flex items-center bg-linear-to-l ${fadeClass} from-60% to-transparent pl-6`}>
          <button type="button" aria-label={t('scrollRight')} onClick={() => scrollBy(1)} className={CHIP_ARROW_CLASS}>
            <ChevronRightIcon aria-hidden className="size-4" />
          </button>
        </div>
      ) : null}
    </div>
  );
};
