import type { TShopPlanInput } from '@smetka/validation';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useShopPlanQuery } from '@/api/queries/shop/shop.queries';
import { ChainLogo } from '@/components/indicators/chain-logo/chain-logo.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';
import { formatDenars } from '@/utils/helpers/format.helpers';
import { SHOP_TOWN_STORAGE_KEY } from '@/utils/constants/storage.constants';
import { LocationResultEnum, LocationServices } from '@/utils/services/location.services';
import { StorageServices } from '@/utils/services/storage.services';

type TPlace = { lat: number; lng: number } | { town: string };

// Home's "my shopping list": its name, how many products, and the one
// store that has the most of it for the least, near the user when location
// was allowed before (never asked here), else in the saved town. Without
// either it offers "Where to buy", which asks. Opens the List tab.
export const HomeListCard = () => {
  const { locale } = useLocale();
  const t = useTranslations('Home');
  const tList = useTranslations('List');
  const { items, isSaved, lists, currentListId } = useShoppingList();

  const [place, setPlace] = useState<TPlace | null>();

  const input = useMemo<TShopPlanInput | undefined>(
    () => (place ? { ...place, items: items.map((item) => ({ id: item.id, qty: item.qty })) } : undefined),
    [place, items],
  );
  const planQuery = useShopPlanQuery(input);

  const name = (isSaved && lists.find((list) => list.id === currentListId)?.name) || tList('title');
  const best = planQuery.data?.plans.find((plan) => plan.maxStores === 1);
  const store = best?.stores[0];

  useEffect(() => {
    let isActive = true;
    void (async () => {
      const position = await LocationServices.getPositionIfAllowed();
      if (position.status === LocationResultEnum.Ok) {
        if (isActive) setPlace({ lat: position.lat, lng: position.lng });
        return;
      }
      const town = await StorageServices.get<string>(SHOP_TOWN_STORAGE_KEY);
      if (isActive) setPlace(town ? { town } : null);
    })();
    return () => {
      isActive = false;
    };
  }, []);

  if (items.length === 0) return null;

  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.navigate('/list')}
      className="gap-3 rounded-card border border-line p-5 active:bg-surface"
    >
      <View className="gap-1">
        <Text accessibilityRole="header" className="text-xl font-semibold text-foreground">
          {name}
        </Text>
        <Text className="text-sm text-slate">{tList('count', { count: items.length })}</Text>
      </View>
      {store && best ? (
        <View className="gap-2 border-t border-line pt-3">
          <Text className="text-sm text-slate">
            {store.distanceKm !== undefined
              ? t('cheapestNearby', { km: store.distanceKm.toLocaleString(locale, { maximumFractionDigits: 1 }) })
              : t('cheapestInTown', { town: store.town ?? planQuery.data?.town ?? '' })}
          </Text>
          <View className="flex-row items-center gap-3">
            <ChainLogo chain={store.chain} size={24} />
            <View className="flex-1">
              <Text numberOfLines={1} className="text-base font-medium text-foreground">
                {store.name}
              </Text>
              {best.missing.length > 0 ? (
                <Text className="text-xs text-slate">{t('missingCount', { count: best.missing.length })}</Text>
              ) : null}
            </View>
            <Text className="text-lg font-semibold text-foreground">{formatDenars(best.total, locale)}</Text>
          </View>
        </View>
      ) : place === undefined || planQuery.isLoading ? (
        <ActivityIndicator className="self-start text-slate" />
      ) : (
        <Pressable accessibilityRole="button" onPress={() => router.push('/shop-plan')} hitSlop={8}>
          <Text className="text-sm font-medium text-teal">{tList('whereToBuy')}</Text>
        </Pressable>
      )}
    </Pressable>
  );
};
