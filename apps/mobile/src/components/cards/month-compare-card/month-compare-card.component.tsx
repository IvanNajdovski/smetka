import { router } from 'expo-router';
import { Pressable, Text } from 'react-native';
import { useTranslations } from 'use-intl';

import { useLocale } from '@/context/locale/useLocale.hook';
import { formatDenars, formatMonth } from '@/utils/helpers/format.helpers';

import type { IMonthCompareCardProps } from './month-compare-card.types';

// Home's and Receipts' "this month's spending vs last month"; opens Spending. The change
// stays neutral: spending more isn't a price rise.
export const MonthCompareCard = ({ comparison }: IMonthCompareCardProps) => {
  const { locale } = useLocale();
  const t = useTranslations('Home');

  const { month, total, receiptCount, previousTotal, changePct } = comparison;

  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.push('/spending')}
      className="gap-2 rounded-card border border-line p-5 active:bg-surface"
    >
      <Text className="text-sm text-slate">{t('monthTitle', { month: formatMonth(month, locale) })}</Text>
      <Text className="text-3xl font-semibold text-foreground">{formatDenars(total, locale)}</Text>
      <Text className="text-sm text-slate">
        {t('monthReceipts', { count: receiptCount })}
        {previousTotal === undefined
          ? null
          : ` · ${
              changePct === undefined || changePct === 0
                ? t('vsLastMonthSame', { amount: formatDenars(previousTotal, locale) })
                : t(changePct > 0 ? 'vsLastMonthMore' : 'vsLastMonthLess', {
                    pct: Math.abs(changePct),
                    amount: formatDenars(previousTotal, locale),
                  })
            }`}
      </Text>
      <Text className="pt-1 text-sm font-medium text-teal">{t('viewSpending')} →</Text>
    </Pressable>
  );
};
