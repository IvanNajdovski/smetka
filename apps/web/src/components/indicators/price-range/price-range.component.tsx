'use client';

import { Popover, PopoverButton, PopoverPanel } from '@headlessui/react';
import { useLocale, useTranslations } from 'next-intl';

import { useHoverPopover } from '@/hooks/use-hover-popover/use-hover-popover.hook';
import { formatDenarRange } from '@/utils/helpers/price.helpers';

import { BAR_GAP, BAR_HEIGHTS, BAR_WIDTH } from './price-range.constants';
import type { IPriceRangeProps } from './price-range.types';

// the chain's price differs between its stores: 1-3 rising bars for how far
// apart (the API's level), beside the store-availability pie. Hovering,
// focusing or tapping opens a Headless UI popover with the range ("69–79
// ден") and that the shown price is the stores' median
export const PriceRange = ({ priceRange, className = '' }: IPriceRangeProps) => {
  const t = useTranslations('PriceRange');
  const locale = useLocale();
  const { buttonRef, handlers } = useHoverPopover();
  const { low, high, level } = priceRange;
  const label = t('label', { range: formatDenarRange(low, high, locale) });

  return (
    <Popover className={`inline-flex shrink-0 ${className}`}>
      {({ open, close }) => {
        const h = handlers(open, close);
        return (
          <>
            <PopoverButton
              ref={buttonRef}
              aria-label={label}
              {...h.button}
              className="-m-1 rounded-sm p-1 focus-visible:outline-2 focus-visible:outline-teal"
            >
              <svg viewBox="0 0 12 12" aria-hidden className="size-3.5">
                {BAR_HEIGHTS.map((height, i) => (
                  <rect
                    key={height}
                    x={1 + i * (BAR_WIDTH + BAR_GAP)}
                    y={12 - height}
                    width={BAR_WIDTH}
                    height={height}
                    rx="0.5"
                    className={i < level ? 'fill-amber' : 'fill-slate/35'}
                  />
                ))}
              </svg>
            </PopoverButton>
            <PopoverPanel
              anchor={{ to: 'top', gap: 6, padding: 12 }}
              {...h.panel}
              className="z-50 max-w-64 rounded-card border border-line bg-surface px-3 py-2 shadow-lg"
            >
              <p className="text-xs font-medium text-foreground">{label}</p>
              <p className="mt-0.5 text-xs text-slate">{t('median')}</p>
            </PopoverPanel>
          </>
        );
      }}
    </Popover>
  );
};
