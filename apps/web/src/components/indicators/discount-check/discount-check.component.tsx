'use client';

import { Popover, PopoverButton, PopoverPanel } from '@headlessui/react';
import { useLocale, useTranslations } from 'next-intl';

import { useHoverPopover } from '@/hooks/use-hover-popover/use-hover-popover.hook';
import { formatDenars } from '@/utils/helpers/price.helpers';

import type { IDiscountCheckProps } from './discount-check.types';

// "Not a real discount" under a chain's name, when its promotion names an
// old price it didn't really charge before. Hovering, focusing or tapping
// opens a popover with what it usually cost there before the promotion
export const DiscountCheck = ({ offer, className = '' }: IDiscountCheckProps) => {
  const t = useTranslations('DiscountCheck');
  const locale = useLocale();
  const { open, buttonRef, button, panel } = useHoverPopover();
  const check = offer.discountCheck;
  if (!check) return null;
  return (
    <Popover className={`flex ${className}`}>
      <PopoverButton
        ref={buttonRef}
        {...button}
        aria-expanded={open}
        className="rounded-chip bg-danger-soft px-1.5 py-0.5 text-left text-xs font-medium text-danger focus-visible:outline-2 focus-visible:outline-teal"
      >
        {t('label')}
      </PopoverButton>
      {open ? (
        <PopoverPanel
          static
          anchor={{ to: 'bottom start', gap: 6, padding: 12 }}
          {...panel}
          className="z-50 rounded-card border border-line bg-surface px-3 py-2 text-xs text-foreground shadow-lg"
        >
          {/* its own width: the anchored panel's max-width is Headless UI's */}
          <p className="w-56">
            {t('why', { usual: formatDenars(check.usualPrice, locale), claimed: formatDenars(check.claimedPrice, locale) })}
          </p>
        </PopoverPanel>
      ) : null}
    </Popover>
  );
};
