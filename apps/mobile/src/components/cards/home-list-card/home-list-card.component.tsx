import { shopOptions } from '@smetka/api-client';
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

// Home's "my shopping list": its name, how many products, and the recommended
// trip for unchecked products near the user when location
// was allowed before (never asked here), else in the saved town. Without
// either it offers "Where to buy", which asks. Opens the List tab.
export const HomeListCard = () => {
  const { locale } = useLocale();
  const t = useTranslations('Home');
  const tPlan = useTranslations('Plan');
  const tList = useTranslations('List');
  const { items, isSaved, lists, currentListId } = useShoppingList();

  const [place, setPlace] = useState<TPlace | null>();

  const input = useMemo<TShopPlanInput | undefined>(
    () =>
      place
        ? { ...place, items: items.filter((item) => !item.checked).map((item) => ({ id: item.id, qty: item.qty })) }
        : undefined,
    [place, items],
  );
  const planQuery = useShopPlanQuery(input);

  const name = (isSaved && lists.find((list) => list.id === currentListId)?.name) || tList('title');
  const { recommended: best, mix } = useMemo(() => shopOptions(planQuery.data), [planQuery.data]);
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

  const today = useTranslations('Today');
  const done = items.filter((item) => item.checked).length;
  if (items.length === 0) return null;

  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.navigate('/list')}
      className="gap-3 rounded-2xl border border-line bg-surface p-5 active:opacity-80"
    >
      <View className="gap-1">
        <Text accessibilityRole="header" className="text-xl font-semibold text-foreground">
          {name}
        </Text>
        <Text className="text-sm text-slate">{today('progress', { done, total: items.length })}</Text>
        <View className="mt-2 h-2 overflow-hidden rounded-full bg-line">
          <View className="h-2 bg-teal" style={{ width: `${(done / items.length) * 100}%` }} />
        </View>
      </View>
      {items.every((item) => item.checked) ? null : store && best ? (
        <View className="gap-2 border-t border-line pt-3">
          <Text className="text-sm text-slate">
            {best.stores.length > 1
              ? tPlan('storesTab', { count: best.stores.length })
              : store.distanceKm !== undefined
                ? t('cheapestNearby', { km: store.distanceKm.toLocaleString(locale, { maximumFractionDigits: 1 }) })
                : t('cheapestInTown', { town: store.town ?? planQuery.data?.town ?? '' })}
          </Text>
          <View className="flex-row items-center gap-3">
            <View className="flex-row gap-1">
              {best.stores.map((stop) => (
                <ChainLogo key={stop.storeId} chain={stop.chain} size={24} />
              ))}
            </View>
            <View className="flex-1">
              <Text numberOfLines={1} className="text-base font-medium text-foreground">
                {best.stores.length > 1 ? best.stores.map((stop) => stop.chain.name).join(' + ') : store.name}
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
      ) : null}
      {mix?.saved ? (
        <Text className="font-semibold text-teal">{today('saving', { amount: formatDenars(mix.saved, locale) })}</Text>
      ) : null}
      {done < items.length ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/shop-plan')}
          className="items-center rounded-xl bg-teal-soft py-3"
        >
          <Text className="text-sm font-medium text-teal">{tList('whereToBuy')} →</Text>
        </Pressable>
      ) : null}
    </Pressable>
  );
};
