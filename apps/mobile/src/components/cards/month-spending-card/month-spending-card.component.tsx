import { Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useLocale } from '@/context/locale/useLocale.hook';
import { formatDenars, formatMonth } from '@/utils/helpers/format.helpers';

import type { IMonthSpendingCardProps } from './month-spending-card.types';

export const MonthSpendingCard = ({ month, maxTotal }: IMonthSpendingCardProps) => {
  const { locale } = useLocale();
  const t = useTranslations('Spending');

  const barPercent = maxTotal > 0 ? Math.max((month.total / maxTotal) * 100, 2) : 0;

  return (
    <View className="gap-1.5 py-2.5">
      <View className="flex-row items-baseline justify-between">
        <Text className="text-base text-foreground">{formatMonth(month.month, locale)}</Text>
        <Text className="text-base font-semibold text-foreground">{formatDenars(month.total, locale)}</Text>
      </View>
      <View className="h-2 overflow-hidden rounded-chip border border-ink-2">
        <View style={{ width: `${barPercent}%` }} className="h-full rounded-chip bg-teal" />
      </View>
      <Text className="text-xs text-slate">
        {t('receiptCount', { count: month.receiptCount })}
      </Text>
    </View>
  );
};
