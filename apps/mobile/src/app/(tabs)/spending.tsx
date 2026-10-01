import { useMemo } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';

import { useSpendingQuery } from '@/api/queries/receipts/receipts.queries';
import { MonthSpendingCard } from '@/components/cards/month-spending-card/month-spending-card.component';
import { TopProductCard } from '@/components/cards/top-product-card/top-product-card.component';
import { ScreenLoader } from '@/components/indicators/screen-loader/screen-loader.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { ScreenShell } from '@/components/layouts/screen-shell/screen-shell.component';

const SpendingScreen = () => {
  const spendingQuery = useSpendingQuery();

  const maxMonthTotal = useMemo(
    () => Math.max(0, ...(spendingQuery.data?.months.map((month) => month.total) ?? [])),
    [spendingQuery.data],
  );
  const isEmpty = spendingQuery.data?.months.length === 0;

  if (spendingQuery.isLoading) {
    return (
      <ScreenShell title="Spending" edges={['top']}>
        <ScreenLoader />
      </ScreenShell>
    );
  }

  return (
    <ScreenShell title="Spending" edges={['top']}>
      <ScrollView
        contentContainerClassName="gap-6 px-5 pb-6"
        refreshControl={
          <RefreshControl refreshing={spendingQuery.isRefetching} onRefresh={() => void spendingQuery.refetch()} />
        }
      >
        <Text className="text-sm text-slate">
          From your checked receipts only — a receipt with a total mismatch isn&apos;t counted until it&apos;s retaken.
        </Text>

        {spendingQuery.isError ? (
          <FormBanner tone="error">Couldn&apos;t load your spending. Pull down to try again.</FormBanner>
        ) : null}

        {isEmpty ? (
          <Text className="py-10 text-center text-base text-slate">Nothing yet — scan a receipt to see your spending.</Text>
        ) : null}

        {spendingQuery.data && !isEmpty ? (
          <>
            <View className="gap-1">
              <Text className="text-lg font-semibold text-foreground">By month</Text>
              {spendingQuery.data.months.map((month) => (
                <MonthSpendingCard key={month.month} month={month} maxTotal={maxMonthTotal} />
              ))}
            </View>
            <View className="gap-1">
              <Text className="text-lg font-semibold text-foreground">Top products</Text>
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
