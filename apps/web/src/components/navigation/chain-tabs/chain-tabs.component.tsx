'use client';

import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { ChevronLeftIcon, ChevronRightIcon } from '@heroicons/react/20/solid';
import { useTranslations } from 'next-intl';

import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';
import { logoPlateClass } from '@/utils/helpers/logo.helpers';

import { ARROW_CLASS, SCROLL_EDGE_PX, SCROLL_STEP_SHARE, TILE_CLASS } from './chain-tabs.constants';
import type { IChainTab, IChainTabsProgress, IChainTabsProps } from './chain-tabs.types';

// the chain's logo on its plate (light, or dark for a light-ink logo), or its name
const TileFace = ({ tab }: { tab: IChainTab }) =>
  tab.logoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element -- external and API-served images, no next/image loader
    <img src={resolveAssetUrl(tab.logoUrl)} alt="" draggable={false} className="max-h-full max-w-full object-contain" />
  ) : (
    <span className="truncate text-xs font-semibold text-ink">{tab.label}</span>
  );

// the autoplay countdown: a teal bar along the tile's bottom edge that fills
// until the carousel moves on, and holds while it's paused (hover, focus)
const ProgressBar = ({ progress }: { progress?: IChainTabsProgress }) => {
  if (!progress) return <span aria-hidden className="absolute inset-x-0 bottom-0 h-1 bg-teal" />;
  const from = Math.min(1, Math.max(0, 1 - progress.remainingMs / progress.intervalMs));
  return (
    <span
      key={progress.key}
      aria-hidden
      className="absolute inset-x-0 bottom-0 h-1 origin-left bg-teal"
      style={{
        transform: `scaleX(${from})`,
        animation: `tab-progress ${progress.remainingMs}ms linear forwards`,
        animationPlayState: progress.running ? 'running' : 'paused',
        ['--tab-progress-from' as string]: String(from),
      }}
    />
  );
};

// the hero's chain picker, under the slider: every chain as a logo tile
// (greyed until picked; the picked one carries the autoplay countdown) on a
// row that scrolls sideways, with an arrow at each end (disabled at that
// end) and the picked tile kept in view. The tiles are WAI-ARIA tabs with
// arrow keys (roving tabindex).
export const ChainTabs = ({ tabs, selectedIndex, onSelect, progress, label }: IChainTabsProps) => {
  const t = useTranslations('ChainTabs');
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

  // scroll the tile row only (scrollIntoView could scroll the page too)
  useEffect(() => {
    const list = listRef.current;
    const button = buttonRefs.current[selectedIndex];
    if (!list || !button) return;
    const start = button.offsetLeft - list.offsetLeft;
    const end = start + button.offsetWidth;
    if (start < list.scrollLeft) list.scrollTo({ left: start - 8, behavior: 'smooth' });
    else if (end > list.scrollLeft + list.clientWidth) list.scrollTo({ left: end - list.clientWidth + 8, behavior: 'smooth' });
  }, [selectedIndex]);

  return (
    <div className="flex items-center gap-2 sm:gap-3">
      <button type="button" aria-label={t('scrollLeft')} onClick={() => scrollBy(-1)} disabled={!canScroll.left} className={ARROW_CLASS}>
        <ChevronLeftIcon aria-hidden className="size-5" />
      </button>
      <div
        ref={listRef}
        role="tablist"
        aria-label={label ?? t('label')}
        onKeyDown={handleKeyDown}
        onScroll={updateArrows}
        className="relative flex min-w-0 flex-1 gap-2 overflow-x-auto py-1 [scrollbar-width:none] sm:gap-3 [&::-webkit-scrollbar]:hidden"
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
              aria-label={tab.label}
              title={tab.label}
              tabIndex={selected ? 0 : -1}
              onClick={() => onSelect(index)}
              className={`${TILE_CLASS} ${logoPlateClass(tab.logoOnDark)} ${
                selected
                  ? 'border-foreground shadow-lg shadow-ink/10'
                  : 'border-line opacity-75 grayscale-[60%] hover:opacity-100 hover:grayscale-0'
              }`}
            >
              <TileFace tab={tab} />
              {selected ? <ProgressBar progress={progress} /> : null}
            </button>
          );
        })}
      </div>
      <button type="button" aria-label={t('scrollRight')} onClick={() => scrollBy(1)} disabled={!canScroll.right} className={ARROW_CLASS}>
        <ChevronRightIcon aria-hidden className="size-5" />
      </button>
    </div>
  );
};
