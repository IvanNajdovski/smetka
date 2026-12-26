import { NotificationKindEnum, type IWebNotification } from '@smetka/shared-types';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import {
  useMarkNotificationsReadMutation,
  useNotificationFeedQuery,
} from '@/api/queries/notifications/notifications.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { NotificationRowCard } from '@/components/cards/notification-row-card/notification-row-card.component';
import { RowSkeleton } from '@/components/indicators/row-skeleton/row-skeleton.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';

// The inbox: a tap opens the product or the list and marks the entry read
export const NotificationList = () => {
  const t = useTranslations('Notifications');
  const feed = useNotificationFeedQuery();
  const mark = useMarkNotificationsReadMutation();
  const { lists, switchList } = useShoppingList();
  const [isPulled, setIsPulled] = useState(false);

  const items = feed.data?.pages.flatMap((page) => page.items) ?? [];
  const unread = feed.data?.pages[0]?.unread ?? 0;
  const latest = items[0]?.id;

  const open = ({ id, kind, read, target }: IWebNotification) => {
    if (!read) mark.mutate({ id });
    if (kind !== NotificationKindEnum.Weekly) return router.push(target as never);
    // the site's /list/<id>: here the list opens in its tab
    const listId = target.split('/').pop();
    if (listId && lists.some((list) => list.id === listId)) switchList(listId);
    router.navigate('/list');
  };
  const pull = () => {
    setIsPulled(true);
    void feed.refetch().finally(() => setIsPulled(false));
  };
  const retry = () => {
    mark.reset();
    if (feed.isFetchNextPageError) void feed.fetchNextPage();
    else void feed.refetch();
  };

  return (
    <FlatList
      data={items}
      keyExtractor={(item) => item.id}
      renderItem={({ item }) => <NotificationRowCard notification={item} onPress={() => open(item)} />}
      contentContainerClassName="flex-grow pb-6"
      refreshing={isPulled}
      onRefresh={pull}
      onEndReached={() => {
        // after a failure only the button tries again
        if (feed.hasNextPage && !feed.isFetching && !feed.isError) void feed.fetchNextPage();
      }}
      onEndReachedThreshold={0.5}
      ListHeaderComponent={
        <>
          {feed.isError || mark.isError ? (
            <View className="gap-3 px-5 py-4">
              <FormBanner tone="error">{t('error')}</FormBanner>
              <ActionButton variant="secondary" label={t('retry')} onPress={retry} />
            </View>
          ) : null}
          {unread > 0 && latest ? (
            <View className="flex-row items-center justify-between gap-3 border-b border-line px-5 py-3">
              <Text className="shrink text-sm text-slate">{t('count', { n: unread })}</Text>
              <Pressable
                accessibilityRole="button"
                hitSlop={10}
                disabled={mark.isPending}
                onPress={() => mark.mutate({ through: latest })}
                className="active:opacity-60"
              >
                <Text className="text-sm font-medium text-teal">{t('markAll')}</Text>
              </Pressable>
            </View>
          ) : null}
        </>
      }
      ListFooterComponent={feed.isFetchingNextPage ? <ActivityIndicator className="py-6 text-teal" /> : null}
      ListEmptyComponent={
        feed.isPending ? (
          <View className="px-5">
            <RowSkeleton photoSize={10} />
          </View>
        ) : feed.isError ? null : (
          <View className="gap-1 px-5 py-6">
            <Text className="text-base font-medium text-foreground">{t('empty')}</Text>
            <Text className="text-base text-slate">{t('emptyHint')}</Text>
          </View>
        )
      }
    />
  );
};
