'use client';

import { useTranslations } from 'next-intl';

import { formatMonthNumber } from '@/utils/helpers/date.helpers';

import type { IShortDatedChipProps } from './short-dated-chip.types';

// stock near its best-before date, as the chain labels it: an amber chip like
// a 2nd class one (never counted as cheapest), with the month when it's known
export const ShortDatedChip = ({ until, className = '' }: IShortDatedChipProps) => {
  const t = useTranslations('ShortDated');
  return (
    <span
      title={t('title')}
      className={`shrink-0 rounded-chip border border-amber/60 px-1 text-[11px] font-medium whitespace-nowrap text-amber ${className}`}
    >
      {until ? t('labelUntil', { month: formatMonthNumber(until) }) : t('label')}
    </span>
  );
};
