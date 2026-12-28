import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { EndShoppingCard } from '@/components/cards/end-shopping-card/end-shopping-card.component';
import { AppIcon } from '@/components/icons/app-icon/app-icon.component';
import { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';
import { SHOP_CHOICE_STORAGE_KEY } from '@/components/layouts/shop-screen/shop-screen.constants';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';
import { LivePlaceServices } from '@/utils/services/live-place.services';
import { StorageServices } from '@/utils/services/storage.services';

// The trip under way, back in one tap (docs/shopping-flow.md, section 1):
// "Continue shopping · 7 of 17" on Home and the List tab. Signed in with an
// unfinished trip only (the context's `trip`); opens
// Shopping, and its ✕ ends the trip, once confirmed.
export const ContinueShopping = () => {
  const t = useTranslations('List');
  const shop = useTranslations('Shop');
  const { trip, deleteList } = useShoppingList();
  // the trip being asked about, so the question never carries over to another
  const [endingId, setEndingId] = useState<string>();
  if (!trip || trip.items.length === 0) return null;
  // the next shopping starts from the suggestion and from where the phone is then
  const end = async () => {
    await deleteList(trip.id);
    await Promise.all([LivePlaceServices.endTrip(), StorageServices.delete(SHOP_CHOICE_STORAGE_KEY)]);
  };
  if (endingId === trip.id)
    return <EndShoppingCard onKeep={() => setEndingId(undefined)} onEnd={end} />;
  const done = trip.items.filter((i) => i.checked).length;
  return (
    <View className="flex-row items-stretch rounded-card bg-teal">
      <Pressable
        accessibilityRole="link"
        onPress={() => router.push('/shop')}
        className="flex-1 gap-0.5 px-4 py-3 active:opacity-80"
      >
        <Text className="text-base font-semibold text-paper">
          {t('continueShopping', { done, total: trip.items.length })}
        </Text>
        <Text numberOfLines={1} className="text-xs text-paper">
          {(trip.tripSources ?? []).map((s) => s.name).join(' + ')}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={shop('endYes')}
        onPress={() => setEndingId(trip.id)}
        className="w-12 items-center justify-center active:opacity-70"
      >
        <AppIcon name={AppIconEnum.Close} token="paper" size={20} />
      </Pressable>
    </View>
  );
};
