import { spendingColumns } from '@smetka/api-client';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useLocale } from '@/context/locale/useLocale.hook';
import { formatDenars, formatMonth, formatShortMonth } from '@/utils/helpers/format.helpers';
import { monthKey, previousMonthKey } from '@/utils/helpers/home.helpers';

import type { IMonthSpendingChartProps } from './month-spending-chart.types';

const CHART_HEIGHT = 112;

// This month's spending in large against the month before, over a column per
// month; a tapped column shows its own figures there. Changes stay neutral:
// spending more isn't a price rise (that is charts/cost-over-time-chart).
export const MonthSpendingChart = ({ months }: IMonthSpendingChartProps) => {
  const { locale } = useLocale();
  const t = useTranslations('Spending');

  const current = monthKey(new Date());
  const columns = spendingColumns(months, current);
  const [picked, setPicked] = useState<string>();
  const shown = columns.find((c) => c.month === picked) ?? columns[columns.length - 1];

  const changeText = () => {
    if (shown.previousTotal === undefined) return null;
    const than = {
      month: formatMonth(previousMonthKey(shown.month), locale),
      amount: formatDenars(shown.previousTotal, locale),
    };
    if (!shown.changePct) return t('sameAs', than);
    return t(shown.changePct > 0 ? 'moreThan' : 'lessThan', { ...than, pct: Math.abs(shown.changePct) });
  };
  const change = changeText();

  return (
    <View className="gap-4 rounded-card border border-line p-4">
      <View accessibilityLiveRegion="polite" className="gap-1">
        <Text accessibilityRole="header" className="text-sm text-slate">
          {shown.month === current
            ? t('soFar', { month: formatMonth(shown.month, locale) })
            : formatMonth(shown.month, locale)}
        </Text>
        <Text className="text-3xl font-semibold text-foreground">{formatDenars(shown.total, locale)}</Text>
        <Text className="text-sm text-slate">
          {t('receiptCount', { count: shown.receiptCount })}
          {change ? ` · ${change}` : ''}
        </Text>
      </View>
      {columns.length > 1 ? (
        <View className="flex-row gap-1">
          {columns.map((column) => {
            const isShown = column.month === shown.month;
            return (
              <Pressable
                key={column.month}
                accessibilityRole="button"
                accessibilityState={{ selected: isShown }}
                accessibilityLabel={`${formatMonth(column.month, locale)}: ${formatDenars(column.total, locale)}`}
                onPress={() => setPicked(column.month)}
                className="flex-1 items-center gap-1.5"
              >
                <View style={{ height: CHART_HEIGHT }} className="w-full items-center justify-end border-b border-line">
                  <View
                    style={{ height: column.total > 0 ? Math.max(3, column.share * CHART_HEIGHT) : 0, maxWidth: 24 }}
                    className={`w-full rounded-t bg-teal ${isShown ? '' : 'opacity-40'}`}
                  />
                </View>
                <Text numberOfLines={1} className={`text-[10px] ${isShown ? 'font-semibold text-foreground' : 'text-slate'}`}>
                  {formatShortMonth(column.month, locale)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
};
