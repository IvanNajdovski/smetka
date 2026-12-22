import { useUserSettings } from '@/api/queries/user-settings/user-settings.queries';
import { ListBook } from '@/components/lists/list-book/list-book';
import { router, useFocusEffect } from 'expo-router';
import { useMemo, useState, useCallback } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useCostOverTimeQuery, useSpendingQuery } from '@/api/queries/receipts/receipts.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { ChainRail, Restock } from '@/components/discovery/discovery';
import { shopOptions,shareOut } from '@smetka/api-client';
import { ContinueShopping } from '@/components/lists/continue-shopping/continue-shopping.component';
import { useShopPlanQuery } from '@/api/queries/shop/shop.queries';
import { useChainDirectoryQuery, useProductsInfiniteQuery } from '@/api/queries/landing/landing.queries';
import { HomeHeader, Shortcuts } from '@/components/home/home-header';
import { HomeLocation } from '@/components/home/home-location';
import { HomeMap } from '@/components/home/home-map';
import { localStores, type Place } from '@/components/home/home-place';
import { pinned } from '@/components/maps/route.helpers';
import { LocationResultEnum, LocationServices } from '@/utils/services/location.services';
import { DealTileCard } from '@/components/cards/deal-tile-card/deal-tile-card.component';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';
import { HomeListCard } from '@/components/cards/home-list-card/home-list-card.component';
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

const HomeScreen = () => {
  const { isAuthenticated } = useAuth();
  const { items,lists,currentListId } = useShoppingList();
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
  const [hour, setHour] = useState(new Date().getHours());
  const [place, setPlace] = useState<Place>();
  const [open, setOpen] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setHour(new Date().getHours());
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
  const remaining = items.filter((i) => !i.checked);
  const directory = useChainDirectoryQuery();
  const local = useMemo(() => localStores(directory.data, place), [directory.data, place]);
  const wide = useProductsInfiniteQuery({}, !items.length);
  const plan = useShopPlanQuery(
    place && remaining.length
      ? {
          ...place,
          ...('lat' in place && shop.maxKm ? { maxKm: shop.maxKm } : {}),
          ...(shop.excludedChainIds?.length ? { excludeChainIds: shop.excludedChainIds } : {}),
          items: remaining.map(({ id, qty }) => ({ id, qty })),
        }
      : undefined,
  );
  const { recommended, mix, mixRecommended, stores } = useMemo(
    () => shopOptions(plan.data, shop.preference),
    [plan.data, shop.preference],
  );
  const preferredId=lists.find(l=>l.id===currentListId)?.preferredChainId;
  const preferred=stores.find(s=>s.chain.id===preferredId);
  const best=preferred && plan.data ? {maxStores:1,...shareOut([preferred],plan.data.products)} : recommended;
  const trip = best?.stores.filter(pinned) ?? [];
  const hasRoute = trip.length > 0 && trip.length === best?.stores.length;
  // A town has no origin for distance ranking. Show a cross-section of chains.
  const townPins = local.filter((s, i) => local.findIndex((p) => p.chain.id === s.chain.id) === i);
  const pins = hasRoute ? trip : (place && 'town' in place ? townPins : local).slice(0, 5);
  const start = place && 'lat' in place ? place : undefined;
  const town = place && 'town' in place ? place.town : start ? t('Route.you') : undefined;
  const showMap = () => setOpen(true);
  return (
    <ScreenShell edges={['top']}>
      <ScrollView contentContainerClassName="gap-5 px-5 pb-8 pt-4">
        <HomeHeader town={town} hour={hour} />
        <ContinueShopping />
        <ListBook/>
        <HomeListCard best={best} mix={preferred || mixRecommended ? undefined : mix} />
        <Shortcuts onMap={showMap} />
        {isAuthenticated ? <MyDealsCarousel withReceipts={hasReceipts} /> : null}
        <DealsCarousel />
        <SeasonCarousel />
        {hasReceipts ? <Restock products={spendingQuery.data?.topProducts ?? []} /> : null}
        <ChainRail local={local.map((s) => s.chain.id)} />
        {pins.length > 0 && (
          <HomeMap
            pins={pins}
            start={start}
            trip={hasRoute}
            open={open}
            onOpen={() => setOpen(true)}
            onClose={() => setOpen(false)}
          />
        )}
        {open && !pins.length && (
          <HomeLocation
            place={place}
            onChoose={setPlace}
            onClose={() => setOpen(false)}
            loading={directory.isLoading || plan.isLoading}
          />
        )}
        {!items.length && wide.data?.pages[0]?.items.length ? (
          <View className="gap-3">
            <Text className="text-xl font-semibold text-foreground">{t('Today.wide')}</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              className="-mx-5"
              contentContainerClassName="gap-3 px-5"
            >
              {wide.data.pages[0].items.slice(0, 8).map((deal) => (
                <DealTileCard key={deal.goldProductId} deal={deal} />
              ))}
            </ScrollView>
          </View>
        ) : null}
        {hasReceipts ? (
          <>
            <Pressable
              accessibilityRole="link"
              onPress={() => router.push('/receipts')}
              className="rounded-xl bg-teal-soft p-4"
            >
              <Text className="text-lg font-semibold text-foreground">{t('Today.buyAgain')} →</Text>
              <Text className="text-sm text-slate">{t('Today.fromReceipt')}</Text>
            </Pressable>
            <MonthCompareCard comparison={compareMonths(months, new Date())} />
            {showsInflation && inflation.length > 0 ? <PersonalInflationCard points={inflation} /> : null}
          </>
        ) : !RECEIPTS_ENABLED ? (
          !isAuthenticated && !items.length ? (
            <ActionButton label={t('Home.listSignIn')} variant="secondary" onPress={() => router.push('/login')} />
          ) : null
        ) : !isAuthenticated || spendingQuery.isSuccess ? (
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
