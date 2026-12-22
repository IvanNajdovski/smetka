import { useUserSettings } from '@/api/queries/user-settings/user-settings.queries';
import { ShopPreferenceEnum, type IShopPrefs, type TShopPlace } from '@smetka/shared-types';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { useShopPlanMutation, useShopTownsQuery } from '@/api/queries/shop/shop.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { ShopPlacePicker } from '@/components/lists/shop-place-picker/shop-place-picker.component';
import { ShopPlanResult } from '@/components/lists/shop-plan-result/shop-plan-result.component';
import { ShopPrefsSheet } from '@/components/lists/shop-prefs-sheet/shop-prefs-sheet.component';
import { useChainDirectoryQuery } from '@/api/queries/landing/landing.queries';
import { useLocale } from '@/context/locale/useLocale.hook';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';
import { LocationResultEnum, LocationServices } from '@/utils/services/location.services';


// "Where to buy": the list's unbought lines split over the cheapest 1, 2 or
// 3 stores near the user, or in a town they pick (POST /shop/plan)
const ShopPlanScreen = () => {
  const { items, lists, currentListId, isSaved, renameList } = useShoppingList();
  const list = isSaved ? lists.find((l) => l.id === currentListId) : undefined;
  const sources = list?.tripSources;
  const { locale } = useLocale();
  const t = useTranslations('Plan');
  const prefsT = useTranslations('ShopPrefs');
  const planMutation = useShopPlanMutation();

  // where and how, saved (docs/shopping-flow.md section 3): asked for once,
  // then one line that opens the sheet
  const [isLocating, setIsLocating] = useState(false);
  const [locationError, setLocationError] = useState<LocationResultEnum>();
  const [sheetOpen, setSheetOpen] = useState(false);
  const { town: savedTown, update, ready, shop, loaded, error: settingsError } = useUserSettings();
  const [prefs, setPrefs] = useState<IShopPrefs>();
  const current = prefs ?? shop;
  // the town saved before prefs existed counts as the place
  const place: TShopPlace | undefined = current.place ?? (savedTown ? { town: savedTown } : undefined);
  const directory = useChainDirectoryQuery();

  const townsQuery = useShopTownsQuery(!place);
  const lines = items.filter((item) => !item.checked);

  const requestPlan = (next: TShopPlace, with_: IShopPrefs = current) => {
    const near = 'lat' in next;
    planMutation.mutate({
      ...(near ? { lat: next.lat, lng: next.lng, ...(with_.maxKm ? { maxKm: with_.maxKm } : {}) } : { town: next.town }),
      ...(with_.excludedChainIds?.length ? { excludeChainIds: with_.excludedChainIds } : {}),
      items: lines.map((item) => ({ id: item.id, qty: item.qty })),
    });
  };
  const savePrefs = (next: IShopPrefs) => {
    setPrefs(next);
    if (ready) update({ shop: next });
    if (next.place) requestPlan(next.place, next);
  };

  // a saved place: straight to the answer
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current || !loaded || !place || lines.length === 0) return;
    asked.current = true;
    requestPlan(place);
  }, [loaded, place]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleUseLocation = async () => {
    setIsLocating(true);
    setLocationError(undefined);
    const result = await LocationServices.getCurrentPosition();
    setIsLocating(false);
    if (result.status === LocationResultEnum.Ok) {
      asked.current = true;
      savePrefs({ ...current, place: { lat: result.lat, lng: result.lng, label: 'gps' } });
    } else setLocationError(result.status);
  };

  const handlePickTown = (town: { town: string }) => {
    if (ready) update({ town: town.town });
    asked.current = true;
    savePrefs({ ...current, place: { town: town.town } });
  };

  const applySheet = (next: IShopPrefs, budget: number | null) => {
    if (list && budget !== (list.budget ?? null)) void renameList(list.name, { budget });
    savePrefs(next);
  };

  const chainCount = directory.data?.chains.length ?? 0;
  const markets = Math.max(
    0,
    chainCount - (current.excludedChainIds ?? []).filter((id) => directory.data?.chains.some((c) => c.chain.id === id)).length,
  );
  const placeName =
    planMutation.data?.town ?? (place && 'town' in place ? place.town : prefsT('placeNear'));
  const placeLine =
    place && 'lat' in place && current.maxKm
      ? prefsT('placeLine', { place: placeName, km: current.maxKm, markets })
      : prefsT('placeLineAny', { place: placeName, markets });
  const fixes = {
    widen:
      place && 'lat' in place && (current.maxKm ?? 0) < 10 && current.maxKm !== undefined
        ? () => savePrefs({ ...current, maxKm: 10 })
        : undefined,
    allMarkets: current.excludedChainIds?.length ? () => savePrefs({ ...current, excludedChainIds: [] }) : undefined,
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
        {!loaded && !settingsError ? (
          <ActivityIndicator className="py-8 text-teal" />
        ) : !place ? (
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
            <Pressable accessibilityRole="button" onPress={() => setSheetOpen(true)} hitSlop={6} className="self-start">
              <Text numberOfLines={1} className="text-sm font-medium text-teal">
                {placeLine} ⚙
              </Text>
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
                preference={current.preference ?? ShopPreferenceEnum.Balanced}
                budget={list?.budget}
                fixes={fixes}
              />
            ) : null}
          </>
        )}
      </ScrollView>
      {sheetOpen ? (
        <ShopPrefsSheet
          prefs={{ ...current, place }}
          budget={list ? (list.budget ?? null) : undefined}
          onApply={applySheet}
          onClose={() => setSheetOpen(false)}
        />
      ) : null}
    </SafeAreaView>
  );
};

export default ShopPlanScreen;
