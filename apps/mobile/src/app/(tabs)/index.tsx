import { useUserSettings } from '@/api/queries/user-settings/user-settings.queries';
import { router, useFocusEffect } from 'expo-router';
import { useMemo, useState, useCallback } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useCostOverTimeQuery, useSpendingQuery } from '@/api/queries/receipts/receipts.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { ChainRail, Restock } from '@/components/discovery/discovery';
import { HomeLists } from '@/components/lists/home-lists/home-lists.component';
import { ContinueShopping } from '@/components/lists/continue-shopping/continue-shopping.component';
import { useChainDirectoryQuery } from '@/api/queries/landing/landing.queries';
import { HomeHeader, Shortcuts } from '@/components/home/home-header';
import { HomeLocation } from '@/components/home/home-location';
import { HomeMap } from '@/components/home/home-map';
import { localStores, type Place } from '@/components/home/home-place';
import { LocationResultEnum, LocationServices } from '@/utils/services/location.services';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';
import { MonthCompareCard } from '@/components/cards/month-compare-card/month-compare-card.component';
import { PersonalInflationCard } from '@/components/cards/personal-inflation-card/personal-inflation-card.component';
import { DealsCarousel } from '@/components/carousels/deals-carousel/deals-carousel.component';
import { MyDealsCarousel } from '@/components/carousels/my-deals-carousel/my-deals-carousel.component';
import { SeasonCarousel } from '@/components/carousels/season-carousel/season-carousel.component';
import { ScreenShell } from '@/components/layouts/screen-shell/screen-shell.component';
import { useAuth } from '@/context/auth/useAuth.hook';
import { RECEIPTS_ENABLED } from '@/utils/constants/features.constants';
import { savedShopPlace } from '@/utils/helpers/shop-place.helpers';
import { compareMonths, INFLATION_MIN_MONTHS, monthsOfReceipts, personalInflation } from '@/utils/helpers/home.helpers';

// Kept short: Shopping in the header (and the trip under way), the
// shortcuts, the lists at one, two and three markets, one row of promotions,
// what's in season, the markets nearby. The rest is browsed on Search.
const HomeScreen = () => {
  const { isAuthenticated } = useAuth();
  const { trip } = useShoppingList();
  const t = useTranslations();
  const spendingQuery = useSpendingQuery(isAuthenticated && RECEIPTS_ENABLED);

  const months = useMemo(() => spendingQuery.data?.months ?? [], [spendingQuery.data]);
  const hasReceipts = RECEIPTS_ENABLED && isAuthenticated && months.length > 0;
  const showsInflation = hasReceipts && monthsOfReceipts(months, new Date()) >= INFLATION_MIN_MONTHS;
  const costQuery = useCostOverTimeQuery(showsInflation);
  const inflation = useMemo(() => personalInflation(costQuery.data?.weeks ?? []), [costQuery.data]);

  const { town: savedTown, busy: loadingSettings, shop } = useUserSettings();
  const savedPlace = savedShopPlace(shop, savedTown);
  // re-run the place lookup only when the saved place itself changes
  const savedPlaceKey = JSON.stringify(savedPlace ?? null);
  const [place, setPlace] = useState<Place>();
  // the open map, on one market or all of them
  const [map, setMap] = useState<{ chainId?: string }>();

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void (async () => {
        if (loadingSettings) return;
        // the saved shopping place first (docs/shopping-flow.md, section 3)
        if (savedPlace) {
          setPlace('town' in savedPlace ? { town: savedPlace.town } : { lat: savedPlace.lat, lng: savedPlace.lng });
          return;
        }
        const pos = await LocationServices.getPositionIfAllowed();
        if (active) setPlace(pos.status === LocationResultEnum.Ok ? { lat: pos.lat, lng: pos.lng } : undefined);
      })();
      return () => {
        active = false;
      };
    }, [loadingSettings, savedPlaceKey]), // eslint-disable-line react-hooks/exhaustive-deps
  );
  const directory = useChainDirectoryQuery();
  const local = useMemo(() => localStores(directory.data, place), [directory.data, place]);
  const start = place && 'lat' in place ? place : undefined;
  const town = place && 'town' in place ? place.town : start ? t('Route.you') : undefined;
  return (
    <ScreenShell edges={['top']}>
      <ScrollView contentContainerClassName="gap-5 px-5 pb-8 pt-4">
        <HomeHeader town={town} />
        {trip?.items.length ? <ContinueShopping /> : null}
        <Shortcuts onMap={() => setMap({})} />
        <HomeLists />
        {isAuthenticated ? (
          <MyDealsCarousel withReceipts={hasReceipts} fallback={<DealsCarousel />} />
        ) : (
          <DealsCarousel />
        )}
        <SeasonCarousel />
        <ChainRail
          local={local.map((s) => s.chain.id)}
          onSelect={local.length ? (chainId) => setMap({ chainId }) : undefined}
        />
        {hasReceipts ? <Restock products={spendingQuery.data?.topProducts ?? []} /> : null}
        {map && local.length > 0 ? (
          <HomeMap stores={local} start={start} chainId={map.chainId} onClose={() => setMap(undefined)} />
        ) : null}
        {map && !local.length ? (
          <HomeLocation
            place={place}
            onChoose={setPlace}
            onClose={() => setMap(undefined)}
            loading={directory.isLoading}
          />
        ) : null}
        {hasReceipts ? (
          <>
            <MonthCompareCard comparison={compareMonths(months, new Date())} />
            {showsInflation && inflation.length > 0 ? <PersonalInflationCard points={inflation} /> : null}
          </>
        ) : RECEIPTS_ENABLED && (!isAuthenticated || spendingQuery.isSuccess) ? (
          <View className="gap-4 rounded-card border border-line p-5">
            <View className="gap-2">
              <Text className="text-xl font-semibold text-foreground">{t('Home.scanTitle')}</Text>
              <Text className="text-base text-slate">{t('Home.scanText')}</Text>
            </View>
            <ActionButton
              label={isAuthenticated ? t('Home.scanAction') : t('Home.signInAction')}
              onPress={() => router.push(isAuthenticated ? '/capture' : '/login')}
            />
          </View>
        ) : null}
      </ScrollView>
    </ScreenShell>
  );
};

export default HomeScreen;
