'use client';

import { useEffect, useRef } from 'react';
import type { KeyboardEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { SparklesIcon } from '@heroicons/react/20/solid';

import { resolveThumbUrl } from '@/utils/helpers/asset-url.helpers';
import { logoPlateClass } from '@/utils/helpers/logo.helpers';
import { formatDenars } from '@/utils/helpers/price.helpers';

import type { IShopStoreTab, IShopStoreTabsProps, TShopStoreTabTone } from './shop-store-tabs.types';

const BADGE_CLASS: Record<TShopStoreTabTone, string> = {
  teal: 'bg-teal-soft text-teal',
  amber: 'bg-amber-soft text-foreground',
  neutral: 'bg-background text-slate',
};

// how much of the list a store has, as a bar (full teal when it has it all)
const FoundMeter = ({ found, total }: { found: number; total: number }) => (
  <span aria-hidden className="block h-1.5 w-full overflow-hidden rounded-full bg-line">
    <span
      className={`block h-full rounded-full ${found === total ? 'bg-teal' : 'bg-teal/50'}`}
      style={{ width: `${total ? (found / total) * 100 : 0}%` }}
    />
  </span>
);

const Logos = ({ tab }: { tab: IShopStoreTab }) =>
  tab.isMix && tab.logos.length === 0 ? (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-control bg-teal-soft">
      <SparklesIcon aria-hidden className="size-4 text-teal" />
    </span>
  ) : (
    // several stores' logos overlap, smaller, in about one logo's width so the name fits
    <span className={`flex shrink-0 ${tab.logos.length > 1 ? '-space-x-3' : ''}`}>
      {tab.logos.map((logo, i) => (
        <span
          key={i}
          className={`flex items-center justify-center overflow-hidden rounded-control ring-2 ring-surface ${tab.logos.length > 1 ? 'size-6' : 'size-8'} ${logoPlateClass(logo.onDark)}`}
        >
          {logo.url ? (
            // eslint-disable-next-line @next/next/no-img-element -- API-served images, no next/image loader
            <img src={resolveThumbUrl(logo.url)} alt="" className={tab.logos.length > 1 ? 'max-h-4 max-w-5 object-contain' : 'max-h-6 max-w-7 object-contain'} />
          ) : null}
        </span>
      ))}
    </span>
  );

// "Where to buy"'s store picker: the cheapest single store first (Best),
// then every other chain's nearest store, then the cheapest mix when
// splitting saves real money. Each tab says what the list costs there, how
// much of it the store has and, against the cheapest store, what the
// products both have cost there. One row that scrolls sideways; WAI-ARIA
// tabs with arrow keys (roving tabindex), the picked one kept in view.
export const ShopStoreTabs = ({ tabs, selectedId, onSelect, panelId }: IShopStoreTabsProps) => {
  const t = useTranslations('ShoppingList');
  const locale = useLocale();
  const buttonRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const selectedIndex = Math.max(
    0,
    tabs.findIndex((tab) => tab.id === selectedId),
  );

  const focusTab = (index: number) => {
    const next = (index + tabs.length) % tabs.length;
    onSelect(tabs[next].id);
    buttonRefs.current[next]?.focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    const moves: Record<string, number> = {
      ArrowRight: selectedIndex + 1,
      ArrowLeft: selectedIndex - 1,
      Home: 0,
      End: tabs.length - 1,
    };
    if (!(e.key in moves)) return;
    e.preventDefault();
    focusTab(moves[e.key]);
  };

  useEffect(() => {
    buttonRefs.current[selectedIndex]?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }, [selectedIndex]);

  return (
    <div
      role="tablist"
      aria-label={t('storeTabsLabel')}
      className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pt-1 pb-2"
    >
      {tabs.map((tab, i) => {
        const isSelected = i === selectedIndex;
        return (
          <button
            key={tab.id}
            ref={(el) => {
              buttonRefs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`store-tab-${tab.id}`}
            aria-selected={isSelected}
            aria-controls={panelId}
            tabIndex={isSelected ? 0 : -1}
            onClick={() => onSelect(tab.id)}
            onKeyDown={onKeyDown}
            className={`flex w-44 shrink-0 snap-start flex-col gap-2 rounded-card border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal ${
              isSelected ? 'border-teal bg-teal-soft/40' : 'border-line bg-surface hover:bg-background'
            }`}
          >
            <span className="flex items-center gap-2">
              <Logos tab={tab} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1">
                  <span className="truncate text-sm font-semibold text-foreground">{tab.title}</span>
                  {tab.isBest ? (
                    <span className="shrink-0 rounded-chip bg-teal px-1 py-0.5 text-[10px] font-semibold uppercase text-paper">
                      {t('cheapestBadge')}
                    </span>
                  ) : null}
                </span>
                {tab.subtitle ? <span className="block truncate text-xs text-slate">{tab.subtitle}</span> : null}
              </span>
            </span>
            <span className="text-lg leading-none font-semibold tracking-tight text-foreground tabular-nums">
              {formatDenars(tab.total, locale)}
            </span>
            <span className="flex flex-col gap-1">
              <FoundMeter found={tab.found} total={tab.productCount} />
              <span className="text-xs text-ink-2 tabular-nums">
                {tab.found === tab.productCount
                  ? t('otherAll')
                  : t('otherFound', { found: String(tab.found), total: String(tab.productCount) })}
              </span>
            </span>
            {tab.badge ? (
              <span className={`self-start rounded-chip px-1.5 py-0.5 text-xs font-medium tabular-nums ${BADGE_CLASS[tab.badge.tone]}`}>
                {tab.badge.text}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
};
