import { useUserSettings } from '@/api/queries/user-settings/user-settings.queries';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { useShopPlanMutation, useShopTownsQuery } from '@/api/queries/shop/shop.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { ShopPlacePicker } from '@/components/lists/shop-place-picker/shop-place-picker.component';
import { ShopPlanResult } from '@/components/lists/shop-plan-result/shop-plan-result.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';
import { LocationResultEnum, LocationServices } from '@/utils/services/location.services';

type TPlace = { lat: number; lng: number } | { town: string };

// "Where to buy": the list's unbought lines split over the cheapest 1, 2 or
// 3 stores near the user, or in a town they pick (POST /shop/plan)
const ShopPlanScreen = () => {
  const { items, lists, currentListId } = useShoppingList();
  const sources = lists.find((l) => l.id === currentListId)?.tripSources;
  const { locale } = useLocale();
  const t = useTranslations('Plan');
  const planMutation = useShopPlanMutation();

  const [place, setPlace] = useState<TPlace>();
  const [isLocating, setIsLocating] = useState(false);
  const [locationError, setLocationError] = useState<LocationResultEnum>();
  const { town: savedTown, update, ready } = useUserSettings();

  const townsQuery = useShopTownsQuery(!place);
  const lines = items.filter((item) => !item.checked);

  const requestPlan = (next: TPlace) => {
    setPlace(next);
    planMutation.mutate({ ...next, items: lines.map((item) => ({ id: item.id, qty: item.qty })) });
  };

  const handleUseLocation = async () => {
    setIsLocating(true);
    setLocationError(undefined);
    const result = await LocationServices.getCurrentPosition();
    setIsLocating(false);
    if (result.status === LocationResultEnum.Ok) requestPlan({ lat: result.lat, lng: result.lng });
    else setLocationError(result.status);
  };

  const handlePickTown = (town: { town: string }) => {
    if (ready) update({ town: town.town });
    requestPlan({ town: town.town });
  };

  const handleChangePlace = () => {
    planMutation.reset();
    setPlace(undefined);
  };

  if (lines.length === 0 && !planMutation.data) {
    return (
      <View className="flex-1 bg-background px-5 py-6">
        <Text className="text-base text-slate">{t('emptyList')}</Text>
      </View>
    );
  }

  return (
    <SafeAreaView edges={['bottom']} className="flex-1 bg-background">
      <ScrollView contentContainerClassName="gap-4 px-5 py-4">
        {!place ? (
          <ShopPlacePicker
            towns={townsQuery.data}
            savedTown={savedTown}
            isTownsLoading={townsQuery.isLoading}
            hasTownsError={townsQuery.isError}
            isLocating={isLocating}
            locationError={locationError}
            onUseLocation={handleUseLocation}
            onPickTown={handlePickTown}
          />
        ) : (
          <>
            {/* what's being shopped (the screen's back button returns to the list as it was) */}
            <Text className="text-base text-slate">
              {sources && sources.length > 1
                ? t('headerFromLists', { count: lines.length, lists: sources.length })
                : t('header', { count: lines.length })}
            </Text>
            <Pressable accessibilityRole="button" onPress={handleChangePlace} hitSlop={6} className="self-start">
              <Text className="text-sm font-medium text-teal">{t('change')}</Text>
            </Pressable>
            {planMutation.isPending ? <ActivityIndicator className="py-8 text-teal" /> : null}
            {planMutation.isError ? (
              <View className="gap-3">
                <FormBanner tone="error">{t('loadError')}</FormBanner>
                <ActionButton label={t('tryAgain')} variant="secondary" onPress={() => requestPlan(place)} />
              </View>
            ) : null}
            {planMutation.data ? (
              <ShopPlanResult
                start={'lat' in place ? place : undefined}
                result={planMutation.data}
                locale={locale}
                total={planMutation.data.products.length}
              />
            ) : null}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

export default ShopPlanScreen;
