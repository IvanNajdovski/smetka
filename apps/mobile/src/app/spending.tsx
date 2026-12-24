import { useMemo } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useCostOverTimeQuery, useSpendingQuery } from '@/api/queries/receipts/receipts.queries';
import { MonthSpendingCard } from '@/components/cards/month-spending-card/month-spending-card.component';
import { TopProductCard } from '@/components/cards/top-product-card/top-product-card.component';
import { CostOverTimeChart } from '@/components/charts/cost-over-time-chart/cost-over-time-chart.component';
import { ScreenLoader } from '@/components/indicators/screen-loader/screen-loader.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { ScreenShell } from '@/components/layouts/screen-shell/screen-shell.component';

const SpendingScreen = () => {
  const t = useTranslations('Spending');
  const tCost = useTranslations('CostChart');
  const spendingQuery = useSpendingQuery();
  const costQuery = useCostOverTimeQuery(true);

  const maxMonthTotal = useMemo(
    () => Math.max(0, ...(spendingQuery.data?.months.map((month) => month.total) ?? [])),
    [spendingQuery.data],
  );
  const isEmpty = spendingQuery.data?.months.length === 0;

  if (spendingQuery.isLoading) {
    return (
      <ScreenShell edges={['bottom']}>
        <ScreenLoader />
      </ScreenShell>
    );
  }

  return (
    <ScreenShell edges={['bottom']}>
      <ScrollView
        contentContainerClassName="gap-6 px-5 py-4"
        refreshControl={
          <RefreshControl
            refreshing={spendingQuery.isRefetching}
            onRefresh={() => {
              void spendingQuery.refetch();
              void costQuery.refetch();
            }}
          />
        }
      >
        <Text className="text-sm text-slate">{t('intro')}</Text>

        {spendingQuery.isError ? (
          <FormBanner tone="error">{t('loadError')}</FormBanner>
        ) : null}

        {isEmpty ? (
          <Text className="py-10 text-center text-base text-slate">{t('empty')}</Text>
        ) : null}

        {spendingQuery.data && !isEmpty ? (
          <>
            <View className="gap-1">
              <Text className="text-lg font-semibold text-foreground">{t('byMonth')}</Text>
              {spendingQuery.data.months.map((month) => (
                <MonthSpendingCard key={month.month} month={month} maxTotal={maxMonthTotal} />
              ))}
            </View>
            {costQuery.data && costQuery.data.weeks.length > 1 ? (
              <CostOverTimeChart data={costQuery.data} title={tCost('titleAll')} />
            ) : null}
            <View className="gap-1">
              <Text className="text-lg font-semibold text-foreground">{t('topProducts')}</Text>
              {spendingQuery.data.topProducts.map((product, index) => (
                <TopProductCard
                  key={`${product.goldProductId ?? 'raw'}-${product.name}`}
                  product={product}
                  rank={index + 1}
                />
              ))}
            </View>
          </>
        ) : null}
      </ScrollView>
    </ScreenShell>
  );
};

export default SpendingScreen;
