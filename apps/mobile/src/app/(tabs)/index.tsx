import { router } from 'expo-router';
import { useMemo } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { INFLATION_MIN_MONTHS, inflationMonths, monthsOfReceipts, personalInflation, pickChainInflation } from '@smetka/api-client';
import { useTranslations } from 'use-intl';

import { useCostOverTimeQuery, useInflationByChainQuery, useSpendingQuery } from '@/api/queries/receipts/receipts.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { Restock } from '@/components/discovery/discovery';
import { DealsCarousel } from '@/components/carousels/deals-carousel/deals-carousel.component';
import { NearbyMarkets } from '@/components/home/nearby-markets';
import { HomeLists } from '@/components/lists/home-lists/home-lists.component';
import { ContinueShopping } from '@/components/lists/continue-shopping/continue-shopping.component';
import { HomeHeader } from '@/components/home/home-header';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';
import { PersonalInflationCard } from '@/components/cards/personal-inflation-card/personal-inflation-card.component';
import { SpendingBreakdownCard } from '@/components/cards/spending-breakdown-card/spending-breakdown-card.component';
import { ScreenShell } from '@/components/layouts/screen-shell/screen-shell.component';
import { useAuth } from '@/context/auth/useAuth.hook';
import { useRefreshHome } from '@/hooks/use-refresh-home/use-refresh-home.hook';
import { RECEIPTS_ENABLED } from '@/utils/constants/features.constants';

// About the shopper: Shopping in the header (and the trip under way), where
// the money went by market or category, the lists with their best trip, what
// to restock and my inflation. Promotions, what's in season and the markets
// are on Search; without receipts today's promotions and the markets show here too.
const HomeScreen = () => {
  const { isAuthenticated } = useAuth();
  const { trip } = useShoppingList();
  const t = useTranslations();
  const { isRefreshing, refresh } = useRefreshHome();
  const spendingQuery = useSpendingQuery(isAuthenticated && RECEIPTS_ENABLED);

  const months = useMemo(() => spendingQuery.data?.months ?? [], [spendingQuery.data]);
  const hasReceipts = RECEIPTS_ENABLED && isAuthenticated && months.length > 0;
  // known to have none, so they don't flash while the receipts load
  const showsBrowse = !RECEIPTS_ENABLED || !isAuthenticated || (spendingQuery.isSuccess && !hasReceipts);
  const showsInflation = hasReceipts && monthsOfReceipts(months, new Date()) >= INFLATION_MIN_MONTHS;
  const costQuery = useCostOverTimeQuery(showsInflation);
  const inflation = useMemo(() => personalInflation(costQuery.data?.weeks ?? []), [costQuery.data]);
  const byChainQuery = useInflationByChainQuery(showsInflation);
  const picks = useMemo(
    () => pickChainInflation(byChainQuery.data, inflationMonths(byChainQuery.data)[0]),
    [byChainQuery.data],
  );

  return (
    <ScreenShell edges={['top']}>
      <ScrollView
        contentContainerClassName="gap-5 px-5 pb-8 pt-4"
        refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={() => void refresh()} />}
      >
        <HomeHeader />
        {trip?.items.length ? <ContinueShopping /> : null}
        {hasReceipts ? (
          <SpendingBreakdownCard months={months} />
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
        <HomeLists />
        {showsBrowse ? (
          <>
            <DealsCarousel />
            <NearbyMarkets />
          </>
        ) : null}
        {hasReceipts ? <Restock products={spendingQuery.data?.topProducts ?? []} /> : null}
        {showsInflation && inflation.length > 0 ? (
          <PersonalInflationCard points={inflation} picks={picks} onSeeAll={() => router.push('/inflation')} />
        ) : null}
      </ScrollView>
    </ScreenShell>
  );
};

export default HomeScreen;
