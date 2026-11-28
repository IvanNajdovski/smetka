'use client';

import { useRef } from 'react';
import { Popover, PopoverButton, PopoverPanel } from '@headlessui/react';
import { useTranslations } from 'next-intl';

import { StoreAvailabilityStores } from './store-availability-stores.component';
import { HOVER_CLOSE_MS, PIE_CIRCUMFERENCE, PIE_RADIUS } from './store-availability.constants';
import type { IStoreAvailabilityProps } from './store-availability.types';

// how many of a chain's stores list the product today, as a small pie (full
// teal at every store, an amber slice for some). Hovering, focusing or
// tapping it opens a Headless UI popover with the words ("at 23 of 40
// stores"); with `stores` (the product page) it also lists those stores with
// directions. The popover stays while the pointer is on it
export const StoreAvailability = ({ availability, stores: storesFor, className = '' }: IStoreAvailabilityProps) => {
  const t = useTranslations('Availability');
  const buttonRef = useRef<HTMLButtonElement>(null);
  const closeTimer = useRef<number | undefined>(undefined);
  const { stores, of } = availability;
  const everywhere = stores >= of;
  const label = everywhere ? t('allStores', { of }) : t('someStores', { stores, of });

  return (
    <Popover className={`inline-flex shrink-0 ${className}`}>
      {({ open, close }) => {
        const keep = () => window.clearTimeout(closeTimer.current);
        const leave = () => {
          keep();
          closeTimer.current = window.setTimeout(() => close(), HOVER_CLOSE_MS);
        };
        const enter = () => {
          keep();
          // a hover opens it the way a click would (the click toggles on touch)
          if (!open) buttonRef.current?.click();
        };
        return (
          <>
            <PopoverButton
              ref={buttonRef}
              aria-label={label}
              onMouseEnter={enter}
              onMouseLeave={leave}
              className="-m-1 rounded-full p-1 focus-visible:outline-2 focus-visible:outline-teal"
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
            </PopoverButton>
            <PopoverPanel
              anchor={{ to: 'top', gap: 6, padding: 12 }}
              onMouseEnter={keep}
              onMouseLeave={leave}
              className={`z-50 rounded-card border border-line bg-surface px-3 py-2 shadow-lg ${storesFor ? 'w-80 max-w-[calc(100vw-2rem)]' : 'max-w-64'}`}
            >
              <p className="text-xs font-medium text-foreground">{label}</p>
              {storesFor ? <StoreAvailabilityStores goldProductId={storesFor.goldProductId} chain={storesFor.chain} /> : null}
            </PopoverPanel>
          </>
        );
      }}
    </Popover>
  );
};
