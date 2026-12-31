import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { ActivityIndicator, FlatList, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { useReceiptsInfiniteQuery, useSpendingItemsQuery } from '@/api/queries/receipts/receipts.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { ReceiptCard } from '@/components/cards/receipt-card/receipt-card.component';
import { SpendingItemCard } from '@/components/cards/spending-item-card/spending-item-card.component';
import { ScreenLoader } from '@/components/indicators/screen-loader/screen-loader.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { formatMonth } from '@/utils/helpers/format.helpers';

const LIST = 'gap-3 px-5 py-4';

const openReceipt = (id: string) => router.push({ pathname: '/receipts/[id]', params: { id } });

const LoadError = ({ text, onRetry }: { text: string; onRetry: () => void }) => {
  const t = useTranslations('Search');
  return (
    <View className="gap-3 px-5 py-4">
      <FormBanner tone="error">{text}</FormBanner>
      <ActionButton label={t('retry')} variant="secondary" onPress={onRetry} />
    </View>
  );
};

/** the month's receipts, one market's or all */
const MonthReceipts = ({ month, chainId }: { month: string; chainId?: string }) => {
  const { locale } = useLocale();
  const t = useTranslations('Receipts');
  const query = useReceiptsInfiniteQuery(true, { month, chainId });
  const receipts = useMemo(() => query.data?.pages.flatMap((page) => page.items) ?? [], [query.data]);

  if (query.isLoading) return <ScreenLoader />;
  if (query.isError && !receipts.length) return <LoadError text={t('loadError')} onRetry={() => void query.refetch()} />;
  return (
    <FlatList
      data={receipts}
      keyExtractor={(receipt) => receipt.id}
      contentContainerClassName={LIST}
      ListHeaderComponent={<Text className="text-sm text-slate">{formatMonth(month, locale)}</Text>}
      renderItem={({ item }) => <ReceiptCard receipt={item} onPress={() => openReceipt(item.id)} />}
      onEndReachedThreshold={0.5}
      onEndReached={() => {
        if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
      }}
      ListFooterComponent={query.isFetchingNextPage ? <ActivityIndicator className="py-4 text-teal" /> : null}
    />
  );
};

/** a category's products that month, or the lines still to sort */
const MonthItems = ({ month, categoryId }: { month: string; categoryId?: string }) => {
  const { locale } = useLocale();
  const t = useTranslations('HomeSpending');
  const query = useSpendingItemsQuery(month, categoryId);

  if (query.isLoading) return <ScreenLoader />;
  if (!query.data) return <LoadError text={t('itemsError')} onRetry={() => void query.refetch()} />;
  return (
    <FlatList
      data={query.data.items}
      keyExtractor={(item, i) => `${item.receiptId ?? item.goldProductId}-${i}`}
      contentContainerClassName={LIST}
      ListHeaderComponent={
        <View className="gap-1">
          <Text className="text-sm text-slate">{formatMonth(month, locale)}</Text>
          {categoryId ? null : <Text className="text-base text-foreground">{t('sortHint')}</Text>}
        </View>
      }
      ListEmptyComponent={<Text className="py-10 text-center text-base text-slate">{t('itemsEmpty')}</Text>}
      renderItem={({ item }) => (
        <SpendingItemCard
          item={item}
          onPress={() => {
            // a line is sorted on its receipt, where the ones without a product come first
            if (item.receiptId) openReceipt(item.receiptId);
            else if (item.goldProductId) router.push({ pathname: '/products/[id]', params: { id: item.goldProductId } });
          }}
        />
      )}
    />
  );
};

// What is behind a number on Home's spending ring
const SpendingDetailsScreen = () => {
  const { month, title, what, chainId, categoryId } = useLocalSearchParams<{
    month: string;
    title: string;
    what: 'receipts' | 'items';
    chainId?: string;
    categoryId?: string;
  }>();

  return (
    <SafeAreaView edges={['bottom']} className="flex-1 bg-background">
      <Stack.Screen options={{ title }} />
      {what === 'receipts' ? <MonthReceipts month={month} chainId={chainId} /> : <MonthItems month={month} categoryId={categoryId} />}
    </SafeAreaView>
  );
};

export default SpendingDetailsScreen;
