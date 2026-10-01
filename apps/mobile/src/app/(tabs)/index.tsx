import { router } from 'expo-router';
import { useMemo } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, Text, View } from 'react-native';

import { useReceiptsInfiniteQuery } from '@/api/queries/receipts/receipts.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { ReceiptCard } from '@/components/cards/receipt-card/receipt-card.component';
import { ScreenLoader } from '@/components/indicators/screen-loader/screen-loader.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { ScreenShell } from '@/components/layouts/screen-shell/screen-shell.component';
import { useAuth } from '@/context/auth/useAuth.hook';

const ReceiptsScreen = () => {
  const { clearAccessToken } = useAuth();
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

  const logOutLink = (
    <Pressable accessibilityRole="button" onPress={() => void clearAccessToken()}>
      <Text className="text-sm text-slate">Log out</Text>
    </Pressable>
  );

  if (receiptsQuery.isLoading) {
    return (
      <ScreenShell title="Receipts" headerRight={logOutLink} edges={['top']}>
        <ScreenLoader />
      </ScreenShell>
    );
  }

  return (
    <ScreenShell title="Receipts" headerRight={logOutLink} edges={['top']}>
      {receiptsQuery.isError ? (
        <View className="px-5 pb-3">
          <FormBanner tone="error">Couldn&apos;t load your receipts. Pull down to try again.</FormBanner>
        </View>
      ) : null}
      <FlatList
        data={receipts}
        keyExtractor={(receipt) => receipt.id}
        contentContainerClassName="flex-grow gap-3 px-5 pb-6"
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
              <Text className="text-center text-xl font-semibold text-foreground">No receipts yet</Text>
              <Text className="text-center text-base text-slate">
                Scan the QR code and photograph the items of your next fiscal receipt.
              </Text>
              <ActionButton label="Scan a receipt" onPress={() => router.push('/capture')} />
            </View>
          )
        }
      />
    </ScreenShell>
  );
};

export default ReceiptsScreen;
