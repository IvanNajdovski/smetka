'use client';

import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { ChevronLeftIcon, ChevronRightIcon } from '@heroicons/react/20/solid';

import { SCROLL_EDGE_PX, SCROLL_STEP_SHARE } from './chain-tabs.constants';
import type { IChainTabsProps } from './chain-tabs.types';

const ARROW_CLASS =
  'absolute top-1/2 z-10 flex size-8 -translate-y-1/2 items-center justify-center rounded-full border border-line bg-surface text-ink-2 shadow-sm transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal';

// the hero's chain names, the active one marked with a dot; arrow keys move
// between tabs (WAI-ARIA tabs pattern, roving tabindex). When the names
// don't fit, they scroll sideways with an arrow button at each end that has
// more, and the selected tab (autoplay moves it) is kept in view.
export const ChainTabs = ({ tabs, selectedIndex, onSelect }: IChainTabsProps) => {
  const listRef = useRef<HTMLDivElement>(null);
  const buttonRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [canScroll, setCanScroll] = useState({ left: false, right: false });

  const updateArrows = () => {
    const list = listRef.current;
    if (!list) return;
    const left = list.scrollLeft > SCROLL_EDGE_PX;
    const right = list.scrollLeft + list.clientWidth < list.scrollWidth - SCROLL_EDGE_PX;
    setCanScroll((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  };

  const scrollBy = (direction: 1 | -1) => {
    const list = listRef.current;
    list?.scrollBy({ left: direction * list.clientWidth * SCROLL_STEP_SHARE, behavior: 'smooth' });
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    const jump = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : undefined;
    if (step === 0 && jump === undefined) return;
    event.preventDefault();
    const next = jump ?? (selectedIndex + step + tabs.length) % tabs.length;
    onSelect(next);
    buttonRefs.current[next]?.focus();
  };

  // the observer reports once on observe, so the arrows start right
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const observer = new ResizeObserver(updateArrows);
    observer.observe(list);
    return () => observer.disconnect();
  }, [tabs.length]);

  // scroll the tab row only (scrollIntoView could scroll the page too)
  useEffect(() => {
    const list = listRef.current;
    const button = buttonRefs.current[selectedIndex];
    if (!list || !button) return;
    const start = button.offsetLeft - list.offsetLeft;
    const end = start + button.offsetWidth;
    if (start < list.scrollLeft) list.scrollTo({ left: start - 16, behavior: 'smooth' });
    else if (end > list.scrollLeft + list.clientWidth)
      list.scrollTo({ left: end - list.clientWidth + 16, behavior: 'smooth' });
  }, [selectedIndex]);

  return (
    <div className="relative">
      {canScroll.left ? (
        <>
          <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 z-[1] w-16 bg-linear-to-r from-background to-transparent" />
          <button type="button" aria-label="Scroll chains left" onClick={() => scrollBy(-1)} className={`${ARROW_CLASS} left-0`}>
            <ChevronLeftIcon aria-hidden className="size-5" />
          </button>
        </>
      ) : null}
      <div
        ref={listRef}
        role="tablist"
        aria-label="Chains"
        onKeyDown={handleKeyDown}
        onScroll={updateArrows}
        className="relative -mx-4 flex gap-5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:gap-8 sm:px-0 lg:gap-11 [&::-webkit-scrollbar]:hidden"
      >
        {tabs.map((tab, index) => {
          const selected = index === selectedIndex;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                buttonRefs.current[index] = el;
              }}
              type="button"
              role="tab"
              id={`${tab.panelId}-tab`}
              aria-selected={selected}
              aria-controls={tab.panelId}
              tabIndex={selected ? 0 : -1}
              onClick={() => onSelect(index)}
              className={`flex shrink-0 items-center py-2 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal sm:text-base ${
                selected ? 'text-foreground' : 'text-slate hover:text-ink-2'
              }`}
            >
              {selected ? <span className="mr-2 block h-2.5 w-2.5 rounded-full bg-foreground" aria-hidden /> : null}
              {tab.label}
            </button>
          );
        })}
      </div>
      {canScroll.right ? (
        <>
          <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 z-[1] w-16 bg-linear-to-l from-background to-transparent" />
          <button type="button" aria-label="Scroll chains right" onClick={() => scrollBy(1)} className={`${ARROW_CLASS} right-0`}>
            <ChevronRightIcon aria-hidden className="size-5" />
          </button>
        </>
      ) : null}
    </div>
  );
};
