'use client';

import { CheckIcon, PlusIcon } from '@heroicons/react/24/outline';

import { useTranslations } from 'next-intl';

import { useAuth } from '@/context/auth/useAuth.hook';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';
import { AnalyticsEventEnum } from '@/utils/constants/analytics.constants';
import { AnalyticsServices } from '@/utils/services/analytics.services';

import type { IListButtonProps } from './list-button.types';

// "Add to list" on a product: a plus that turns into a tick; tapping again
// takes it off. Signed in only (nothing renders for a logged-out visitor).
// Shown once the saved list is read, so it never flips after the first paint.
export const ListButton = ({ product, name, from, tone = 'photo', className = '' }: IListButtonProps) => {
  const t = useTranslations('ShoppingList');
  const { has, toggle, isHydrated } = useShoppingList();
  const { isAuthenticated } = useAuth();

  const isOn = has(product.id);
  const Icon = isOn ? CheckIcon : PlusIcon;

  if (!isAuthenticated) return null;

  return (
    <button
      type="button"
      aria-pressed={isOn}
      aria-label={isOn ? t('removeNamed', { name }) : t('addNamed', { name })}
      title={isOn ? t('onList') : t('add')}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!isOn) AnalyticsServices.track(AnalyticsEventEnum.AddToList, { from });
        toggle(product);
      }}
      className={`flex size-8 items-center justify-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal ${
        isHydrated ? '' : 'invisible'
      } ${
        tone === 'plain'
          ? isOn
            ? 'rounded-control bg-teal text-paper hover:opacity-90'
            : 'rounded-control text-teal ring-1 ring-teal/40 ring-inset hover:bg-teal-soft'
          : tone === 'card'
            ? isOn
              ? 'rounded-control bg-teal text-paper hover:opacity-90 sm:rounded-full sm:shadow-md sm:shadow-ink/20'
              : 'rounded-control text-teal ring-1 ring-teal/40 ring-inset hover:bg-teal-soft sm:rounded-full sm:bg-surface/95 sm:shadow-md sm:shadow-ink/20 sm:ring-0 sm:hover:bg-surface'
            : isOn
              ? 'rounded-full bg-teal text-paper shadow-md shadow-ink/20 hover:opacity-90'
              : 'rounded-full bg-surface/95 text-teal shadow-md shadow-ink/20 hover:bg-surface'
      } ${className}`}
    >
      <Icon aria-hidden className="size-5" strokeWidth={2.25} />
    </button>
  );
};
