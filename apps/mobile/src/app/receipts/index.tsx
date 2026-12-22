import { groupReceiptsByMonth } from '@smetka/api-client';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { ActivityIndicator, RefreshControl, SectionList, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useReceiptsInfiniteQuery, useSpendingQuery } from '@/api/queries/receipts/receipts.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { ReceiptCard } from '@/components/cards/receipt-card/receipt-card.component';
import { ScreenLoader } from '@/components/indicators/screen-loader/screen-loader.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { ScreenShell } from '@/components/layouts/screen-shell/screen-shell.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { formatDenars, formatMonth, monthOf } from '@/utils/helpers/format.helpers';

// every scanned receipt under its month, with what that month's checked
// receipts come to (the server's sum, not just the loaded ones)
const ReceiptsScreen = () => {
  const { locale } = useLocale();
  const t = useTranslations('Receipts');
  const receiptsQuery = useReceiptsInfiniteQuery();
  const spendingQuery = useSpendingQuery();

  const sections = useMemo(
    () =>
      groupReceiptsByMonth(receiptsQuery.data?.pages.flatMap((page) => page.items) ?? [], (r) => monthOf(r.purchasedAt)),
    [receiptsQuery.data],
  );

  const handleEndReached = () => {
    if (receiptsQuery.hasNextPage && !receiptsQuery.isFetchingNextPage) {
      void receiptsQuery.fetchNextPage();
    }
  };

  if (receiptsQuery.isLoading) {
    return (
      <ScreenShell edges={['bottom']}>
        <ScreenLoader />
      </ScreenShell>
    );
  }

  return (
    <ScreenShell edges={['bottom']}>
      {receiptsQuery.isError ? (
        <View className="px-5 pb-3">
          <FormBanner tone="error">{t('loadError')}</FormBanner>
        </View>
      ) : null}
      <SectionList
        sections={sections}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => {
          const spent = spendingQuery.data?.months.find((m) => m.month === section.month);
          return (
            <View className="flex-row flex-wrap items-baseline justify-between gap-x-3 pt-1">
              <Text accessibilityRole="header" className="text-base font-semibold text-foreground">
                {formatMonth(section.month, locale)}
              </Text>
              {spent ? (
                <Text className="text-sm text-slate">
                  {formatDenars(spent.total, locale)} · {t('monthReceipts', { count: spent.receiptCount })}
                </Text>
              ) : null}
            </View>
          );
        }}
        keyExtractor={(receipt) => receipt.id}
        contentContainerClassName="flex-grow gap-3 px-5 py-4"
        renderItem={({ item }) => (
          <ReceiptCard receipt={item} onPress={() => router.push({ pathname: '/receipts/[id]', params: { id: item.id } })} />
        )}
        onEndReached={handleEndReached}
        onEndReachedThreshold={0.5}
        refreshControl={
          <RefreshControl
            refreshing={receiptsQuery.isRefetching && !receiptsQuery.isFetchingNextPage}
            onRefresh={() => {
              void receiptsQuery.refetch();
              void spendingQuery.refetch();
            }}
          />
        }
        ListFooterComponent={
          receiptsQuery.isFetchingNextPage ? <ActivityIndicator className="py-4 text-teal" /> : null
        }
        ListEmptyComponent={
          receiptsQuery.isError ? null : (
            <View className="flex-1 items-center justify-center gap-4 px-6">
              <Text className="text-center text-xl font-semibold text-foreground">{t('emptyTitle')}</Text>
              <Text className="text-center text-base text-slate">{t('emptyText')}</Text>
              <ActionButton label={t('scan')} onPress={() => router.push('/capture')} />
            </View>
          )
        }
      />
    </ScreenShell>
  );
};

export default ReceiptsScreen;
