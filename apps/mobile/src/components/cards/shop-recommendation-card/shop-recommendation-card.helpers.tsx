import { Text } from 'react-native';
import { useTranslations } from 'use-intl';

import { useLocale } from '@/context/locale/useLocale.hook';
import { formatDenars } from '@/utils/helpers/format.helpers';

import type { IBudgetNoteProps } from './shop-recommendation-card.types';

/** "120 ден under budget" (teal) or "40 ден over budget" (danger); nothing without a budget */
export const BudgetNote = ({ total, budget }: IBudgetNoteProps) => {
  const t = useTranslations('Shop');
  const { locale } = useLocale();
  if (!budget) return null;
  const left = budget - total;
  return (
    <Text className={`text-sm font-medium ${left < 0 ? 'text-danger' : 'text-teal'}`}>
      {t(left < 0 ? 'budgetOver' : 'budgetLeft', { amount: formatDenars(Math.abs(left), locale) })}
    </Text>
  );
};
