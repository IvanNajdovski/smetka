'use client';

import { useTranslations } from 'next-intl';
import { NoSymbolIcon } from '@heroicons/react/20/solid';

import type { IUnavailableBadgeProps } from './unavailable-badge.types';

// a product no chain lists today (no price on the latest day): an amber chip
// wherever it can go on the shopping list (receipt lines, the list itself),
// so nobody plans a trip around it
export const UnavailableBadge = ({ className = '' }: IUnavailableBadgeProps) => {
  const t = useTranslations('ShoppingList');
  return (
    <span
      title={t('unavailableHint')}
      className={`inline-flex items-center gap-1 rounded-chip bg-amber-soft px-1.5 py-0.5 text-xs font-medium text-foreground ${className}`}
    >
      <NoSymbolIcon aria-hidden className="size-3.5 text-amber" />
      {t('unavailable')}
    </span>
  );
};
