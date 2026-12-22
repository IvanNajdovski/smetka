'use client';

import { useLocale, useTranslations } from 'next-intl';

import { formatDenars } from '@/utils/helpers/price.helpers';

/** a total against the trip's budget: what's left (teal) or how much over (danger) */
export const BudgetNote = ({ total, budget }: { total: number; budget: number | null }) => {
  const t = useTranslations('Shop');
  const locale = useLocale();
  if (!budget) return null;
  const diff = Math.round((budget - total) * 100) / 100;
  return diff >= 0 ? (
    <p className="text-xs whitespace-nowrap text-teal">{t('budgetLeft', { amount: formatDenars(diff, locale) })}</p>
  ) : (
    <p className="text-xs font-medium whitespace-nowrap text-danger">{t('budgetOver', { amount: formatDenars(-diff, locale) })}</p>
  );
};
