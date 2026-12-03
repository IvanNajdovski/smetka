import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useListProductsQuery } from '@/api/queries/landing/landing.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { ListLineCard } from '@/components/cards/list-line-card/list-line-card.component';
import { ScreenLoader } from '@/components/indicators/screen-loader/screen-loader.component';
import { ScreenShell } from '@/components/layouts/screen-shell/screen-shell.component';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';

const CLEAR_CONFIRM_MS = 3000;

// The shopping list, saved on the phone (no account needed): today's
// lowest price per line, and "Where to buy" over 1-3 stores
const ListScreen = () => {
  const { items, isHydrated, clear } = useShoppingList();
  const t = useTranslations('List');

  const [isConfirmingClear, setIsConfirmingClear] = useState(false);

  const ids = useMemo(() => items.map((item) => item.id), [items]);
  const pricesQuery = useListProductsQuery(ids);
  const priceById = useMemo(
    () => new Map((pricesQuery.data?.items ?? []).map((product) => [product.goldProductId, product.price])),
    [pricesQuery.data],
  );

  // "Clear all" takes two taps (no system dialogs), the second within 3 s
  useEffect(() => {
    if (!isConfirmingClear) return;
    const timer = setTimeout(() => setIsConfirmingClear(false), CLEAR_CONFIRM_MS);
    return () => clearTimeout(timer);
  }, [isConfirmingClear]);

  const handleClear = () => {
    if (!isConfirmingClear) return setIsConfirmingClear(true);
    clear();
    setIsConfirmingClear(false);
  };

  if (!isHydrated) return <ScreenLoader />;

  const isPriced = pricesQuery.isSuccess && !pricesQuery.isPlaceholderData;

  return (
    <ScreenShell
      title={t('title')}
      edges={['top']}
      headerRight={
        items.length > 0 ? (
          <Pressable accessibilityRole="button" onPress={handleClear} hitSlop={8}>
            <Text className={`text-sm font-medium ${isConfirmingClear ? 'text-danger' : 'text-slate'}`}>
              {isConfirmingClear ? t('clearConfirm') : t('clear')}
            </Text>
          </Pressable>
        ) : undefined
      }
    >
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
              <Text className="text-sm text-slate">
                {t('count', { count: items.length })} · {t('savedOnPhone')}
              </Text>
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
    </ScreenShell>
  );
};

export default ListScreen;
