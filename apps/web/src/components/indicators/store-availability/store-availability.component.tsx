'use client';

import { Popover, PopoverButton, PopoverPanel } from '@headlessui/react';
import { useTranslations } from 'next-intl';

import { useHoverPopover } from '@/hooks/use-hover-popover/use-hover-popover.hook';

import { StoreAvailabilityStores } from './store-availability-stores.component';
import { PIE_CIRCUMFERENCE, PIE_RADIUS } from './store-availability.constants';
import type { IStoreAvailabilityProps } from './store-availability.types';

// how many of a chain's stores list the product today, as a small pie (full
// teal at every store, an amber slice for some). Hovering, focusing or
// tapping it opens a Headless UI popover with the words ("at 23 of 40
// stores"), and `withLabel` puts the word "Availability" beside it; with `stores` (the product page) it also lists those stores with
// directions. The popover stays while the pointer is on it
export const StoreAvailability = ({ availability, stores: storesFor, withLabel = false, className = '' }: IStoreAvailabilityProps) => {
  const t = useTranslations('Availability');
  const { open, buttonRef, button, panel } = useHoverPopover();
  const { stores, of } = availability;
  const everywhere = stores >= of;
  const label = everywhere ? t('allStores', { of }) : t('someStores', { stores, of });

  return (
    <Popover className={`inline-flex shrink-0 ${className}`}>
      <PopoverButton
        ref={buttonRef}
        aria-label={label}
        {...button}
        aria-expanded={open}
        className={`-m-1 inline-flex items-center gap-1 p-1 focus-visible:outline-2 focus-visible:outline-teal ${withLabel ? 'rounded-control' : 'rounded-full'}`}
      >
        <svg viewBox="0 0 16 16" aria-hidden className="size-3.5 -rotate-90">
          <circle cx="8" cy="8" r={PIE_RADIUS} fill="none" strokeWidth="3" className="stroke-slate/35" />
          <circle
            cx="8"
            cy="8"
            r={PIE_RADIUS}
            fill="none"
            strokeWidth="3"
            strokeDasharray={`${(PIE_CIRCUMFERENCE * stores) / of} ${PIE_CIRCUMFERENCE}`}
            className={everywhere ? 'stroke-teal' : 'stroke-amber'}
          />
        </svg>
        {withLabel ? <span className="text-xs text-slate">{t('label')}</span> : null}
      </PopoverButton>
      {open ? (
        <PopoverPanel
          static
          anchor={{ to: 'top', gap: 6, padding: 12 }}
          {...panel}
          className={`z-50 flex max-h-(--anchor-max-height) flex-col rounded-card border border-line bg-surface px-3 py-2 shadow-lg ${storesFor ? 'w-80 max-w-[calc(100vw-2rem)]' : 'max-w-64'}`}
        >
          <p className="text-xs font-medium text-foreground">{label}</p>
          {storesFor ? <StoreAvailabilityStores goldProductId={storesFor.goldProductId} chain={storesFor.chain} /> : null}
        </PopoverPanel>
      ) : null}
    </Popover>
  );
};
