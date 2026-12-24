'use client';

import { useTranslations } from 'next-intl';

import type { IReducedChipProps } from './reduced-chip.types';

// stock the chain lists again at a cut price ("-50%" in its text): an amber
// chip like the short-dated one, never counted as cheapest
export const ReducedChip = ({ className = '' }: IReducedChipProps) => {
  const t = useTranslations('Reduced');
  return (
    <span
      title={t('title')}
      className={`shrink-0 rounded-chip border border-amber/60 px-1 text-[11px] font-medium whitespace-nowrap text-amber ${className}`}
    >
      {t('label')}
    </span>
  );
};
