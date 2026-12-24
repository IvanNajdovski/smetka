import { router } from 'expo-router';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useCostOverTimeQuery, useReceiptsInfiniteQuery, useSpendingQuery } from '@/api/queries/receipts/receipts.queries';
import { ReceiptCard } from '@/components/cards/receipt-card/receipt-card.component';
import { TopProductCard } from '@/components/cards/top-product-card/top-product-card.component';
import { CostOverTimeChart } from '@/components/charts/cost-over-time-chart/cost-over-time-chart.component';
import { MonthSpendingChart } from '@/components/charts/month-spending-chart/month-spending-chart.component';
import { ScreenLoader } from '@/components/indicators/screen-loader/screen-loader.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { WorthToday } from '@/components/discovery/worth-today';
import { ScreenShell } from '@/components/layouts/screen-shell/screen-shell.component';

const RECENT_RECEIPTS = 3;

// This month against the last and month by month, then what the same
// products cost over time, what was bought most, and the latest receipts
const SpendingScreen = () => {
  const t = useTranslations('Spending');
  const tCost = useTranslations('CostChart');
  const spendingQuery = useSpendingQuery();
  const costQuery = useCostOverTimeQuery(true);

  const receiptsQuery = useReceiptsInfiniteQuery();
  const recent = (receiptsQuery.data?.pages[0]?.items ?? []).slice(0, RECENT_RECEIPTS);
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
              void receiptsQuery.refetch();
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
            <MonthSpendingChart months={spendingQuery.data.months} />
            <WorthToday worth={spendingQuery.data.worthToday} />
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

        {recent.length > 0 ? (
          <View className="gap-3">
            <View className="flex-row items-center justify-between gap-3">
              <Text accessibilityRole="header" className="text-lg font-semibold text-foreground">
                {t('recentReceipts')}
              </Text>
              <Pressable accessibilityRole="link" hitSlop={10} onPress={() => router.navigate('/receipts')}>
                <Text className="text-sm font-medium text-teal">{t('allReceipts')}</Text>
              </Pressable>
            </View>
            {recent.map((receipt) => (
              <ReceiptCard
                key={receipt.id}
                receipt={receipt}
                onPress={() => router.push({ pathname: '/receipts/[id]', params: { id: receipt.id } })}
              />
            ))}
          </View>
        ) : null}
      </ScrollView>
    </ScreenShell>
  );
};

export default SpendingScreen;
