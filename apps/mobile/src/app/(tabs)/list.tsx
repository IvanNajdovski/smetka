import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useListProductsQuery } from '@/api/queries/landing/landing.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { ConfirmButton } from '@/components/buttons/confirm-button/confirm-button.component';
import { ListLineCard } from '@/components/cards/list-line-card/list-line-card.component';
import { ScreenLoader } from '@/components/indicators/screen-loader/screen-loader.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { ScreenShell } from '@/components/layouts/screen-shell/screen-shell.component';
import { ShoppingListsModal } from '@/components/modals/shopping-lists-modal/shopping-lists-modal.component';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';

// The shopping list: on the phone signed out, the account's lists signed in
// (switch, rename, new, delete in the Lists sheet); today's lowest price per
// line, and "Where to buy" over 1-3 stores
const ListScreen = () => {
  const { items, isHydrated, isSaved, isLoadFailed, retryLoad, lists, currentListId, clear } = useShoppingList();
  const t = useTranslations('List');

  const [isListsOpen, setIsListsOpen] = useState(false);

  const ids = useMemo(() => items.map((item) => item.id), [items]);
  const pricesQuery = useListProductsQuery(ids);
  const priceById = useMemo(
    () => new Map((pricesQuery.data?.items ?? []).map((product) => [product.goldProductId, product.price])),
    [pricesQuery.data],
  );

  if (!isHydrated) return <ScreenLoader />;

  const isPriced = pricesQuery.isSuccess && !pricesQuery.isPlaceholderData;
  const title = (isSaved && lists.find((list) => list.id === currentListId)?.name) || t('title');

  return (
    <ScreenShell
      title={title}
      edges={['top']}
      headerRight={
        isSaved ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => setIsListsOpen(true)}
            hitSlop={8}
            className="rounded-control border border-line px-3 py-1.5 active:bg-surface"
          >
            <Text className="text-sm font-medium text-foreground">{t('lists')}</Text>
          </Pressable>
        ) : undefined
      }
    >
      {isLoadFailed ? (
        <View className="gap-2 px-5 pb-3">
          <FormBanner tone="error">{t('loadError')}</FormBanner>
          <ActionButton label={t('retry')} variant="secondary" onPress={retryLoad} />
        </View>
      ) : null}
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <ListLineCard item={item} price={priceById.get(item.id)} isUnpriced={isPriced && !priceById.has(item.id)} />
        )}
        contentContainerClassName="flex-grow px-5 pb-6"
        ListHeaderComponent={
          items.length > 0 ? (
            <View className="gap-3 pb-2">
              <ActionButton label={t('whereToBuy')} onPress={() => router.push('/shop-plan')} />
              <View className="flex-row items-center justify-between gap-3">
                <Text className="flex-1 text-sm text-slate">
                  {t('count', { count: items.length })} · {isSaved ? t('savedToAccount') : t('savedOnPhone')}
                </Text>
                <ConfirmButton label={t('clear')} confirmLabel={t('clearConfirm')} onConfirm={clear} />
              </View>
            </View>
          ) : null
        }
        ListEmptyComponent={
          <View className="gap-4 py-6">
            <Text className="text-base text-slate">{t('empty')}</Text>
            <ActionButton label={t('findProducts')} variant="secondary" onPress={() => router.navigate('/search')} />
          </View>
        }
      />
      {isSaved ? <ShoppingListsModal isOpen={isListsOpen} onClose={() => setIsListsOpen(false)} /> : null}
    </ScreenShell>
  );
};

export default ListScreen;
