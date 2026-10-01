import { Text, View } from 'react-native';

import { formatDenars, formatMonth } from '@/utils/helpers/format.helpers';

import type { IMonthSpendingCardProps } from './month-spending-card.types';

export const MonthSpendingCard = ({ month, maxTotal }: IMonthSpendingCardProps) => {
  const barPercent = maxTotal > 0 ? Math.max((month.total / maxTotal) * 100, 2) : 0;

  return (
    <View className="gap-1.5 py-2.5">
      <View className="flex-row items-baseline justify-between">
        <Text className="text-base text-foreground">{formatMonth(month.month)}</Text>
        <Text className="text-base font-semibold text-foreground">{formatDenars(month.total)}</Text>
      </View>
      <View className="h-2 overflow-hidden rounded-full border border-ink-2">
        <View style={{ width: `${barPercent}%` }} className="h-full rounded-full bg-teal" />
      </View>
      <Text className="text-xs text-slate">
        {month.receiptCount} {month.receiptCount === 1 ? 'receipt' : 'receipts'}
      </Text>
    </View>
  );
};
