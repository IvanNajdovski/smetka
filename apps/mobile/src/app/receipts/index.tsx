import { router } from 'expo-router';
import { useMemo } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useReceiptsInfiniteQuery } from '@/api/queries/receipts/receipts.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { ReceiptCard } from '@/components/cards/receipt-card/receipt-card.component';
import { ScreenLoader } from '@/components/indicators/screen-loader/screen-loader.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { ScreenShell } from '@/components/layouts/screen-shell/screen-shell.component';

const ReceiptsScreen = () => {
  const t = useTranslations('Receipts');
  const receiptsQuery = useReceiptsInfiniteQuery();

  const receipts = useMemo(
    () => receiptsQuery.data?.pages.flatMap((page) => page.items) ?? [],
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
      <FlatList
        data={receipts}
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
            onRefresh={() => void receiptsQuery.refetch()}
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
