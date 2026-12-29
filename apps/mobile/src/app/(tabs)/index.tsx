import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { INFLATION_MIN_MONTHS, inflationMonths, monthsOfReceipts, personalInflation, pickChainInflation } from '@smetka/api-client';
import { useTranslations } from 'use-intl';

import { useCostOverTimeQuery, useInflationByChainQuery, useSpendingQuery } from '@/api/queries/receipts/receipts.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { ChainRail, Restock } from '@/components/discovery/discovery';
import { HomeLists } from '@/components/lists/home-lists/home-lists.component';
import { ContinueShopping } from '@/components/lists/continue-shopping/continue-shopping.component';
import { HomeHeader } from '@/components/home/home-header';
import { NearbyMap } from '@/components/home/nearby-map';
import { useNearbyStores } from '@/components/home/use-nearby-stores';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';
import { MonthCompareCard } from '@/components/cards/month-compare-card/month-compare-card.component';
import { PersonalInflationCard } from '@/components/cards/personal-inflation-card/personal-inflation-card.component';
import { DealsCarousel } from '@/components/carousels/deals-carousel/deals-carousel.component';
import { MyDealsCarousel } from '@/components/carousels/my-deals-carousel/my-deals-carousel.component';
import { SeasonCarousel } from '@/components/carousels/season-carousel/season-carousel.component';
import { ScreenShell } from '@/components/layouts/screen-shell/screen-shell.component';
import { useAuth } from '@/context/auth/useAuth.hook';
import { RECEIPTS_ENABLED } from '@/utils/constants/features.constants';
import { compareMonths } from '@/utils/helpers/home.helpers';

// Kept short: Shopping in the header (and the trip under way), the
// lists with their best trip, one row of promotions, what's in season, the
// markets nearby. The rest is on Search.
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
  const byChainQuery = useInflationByChainQuery(showsInflation);
  const picks = useMemo(
    () => pickChainInflation(byChainQuery.data, inflationMonths(byChainQuery.data)[0]),
    [byChainQuery.data],
  );

  const nearby = useNearbyStores();
  // the open map, on one market or all of them
  const [map, setMap] = useState<{ chainId?: string }>();
  // the place and the stores are known: the place picker doesn't flash before the map
  const isMapReady = nearby.isPlaceChecked && !nearby.isLoading;
  // left while still looking for the shopper: the map doesn't open by itself on the way back
  useFocusEffect(useCallback(() => () => setMap(undefined), []));

  return (
    <ScreenShell edges={['top']}>
      <ScrollView contentContainerClassName="gap-5 px-5 pb-8 pt-4">
        <HomeHeader />
        {trip?.items.length ? <ContinueShopping /> : null}
        <HomeLists />
        {isAuthenticated ? (
          <MyDealsCarousel withReceipts={hasReceipts} fallback={<DealsCarousel />} />
        ) : (
          <DealsCarousel />
        )}
        <SeasonCarousel />
        <ChainRail
          local={nearby.local.map((s) => s.chain.id)}
          map={{ isLoading: !!map && !isMapReady, open: () => setMap({}) }}
          onSelect={nearby.local.length ? (chainId) => setMap({ chainId }) : undefined}
        />
        {hasReceipts ? <Restock products={spendingQuery.data?.topProducts ?? []} /> : null}
        <NearbyMap nearby={nearby} map={isMapReady ? map : undefined} onClose={() => setMap(undefined)} />
        {hasReceipts ? (
          <>
            <MonthCompareCard comparison={compareMonths(months, new Date())} />
            {showsInflation && inflation.length > 0 ? <PersonalInflationCard points={inflation} picks={picks} onSeeAll={() => router.push('/inflation')} /> : null}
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
