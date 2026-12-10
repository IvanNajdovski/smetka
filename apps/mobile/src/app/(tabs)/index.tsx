import { router } from 'expo-router';
import { useMemo } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useCostOverTimeQuery, useSpendingQuery } from '@/api/queries/receipts/receipts.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { BrowseLinkButton } from '@/components/buttons/browse-link-button/browse-link-button.component';
import { HomeListCard } from '@/components/cards/home-list-card/home-list-card.component';
import { MonthCompareCard } from '@/components/cards/month-compare-card/month-compare-card.component';
import { PersonalInflationCard } from '@/components/cards/personal-inflation-card/personal-inflation-card.component';
import { DealsCarousel } from '@/components/carousels/deals-carousel/deals-carousel.component';
import { MyDealsCarousel } from '@/components/carousels/my-deals-carousel/my-deals-carousel.component';
import { ScreenLoader } from '@/components/indicators/screen-loader/screen-loader.component';
import { ScreenShell } from '@/components/layouts/screen-shell/screen-shell.component';
import { useAuth } from '@/context/auth/useAuth.hook';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';
import { RECEIPTS_ENABLED } from '@/utils/constants/features.constants';
import {
  compareMonths,
  INFLATION_MIN_MONTHS,
  monthsOfReceipts,
  personalInflation,
} from '@/utils/helpers/home.helpers';

// Home adapts to the user (docs/tasks/mobile-app.md, Navigation > Home).
// Signed in with receipts: deals on my products, this month's spending vs
// last month, my shopping list with its cheapest store, and personal
// inflation once receipts span about 3 months; today's promotions below.
// New or signed out: an invitation to scan, the promotions and the ways to
// browse, plus the list when it has products.
// While receipts are off (RECEIPTS_ENABLED), Home leads with the shopping
// list: the list card, or an invitation to start one while it's empty
// (signed out it also offers sign-in for several lists), then the
// promotions and the ways to browse.
const HomeScreen = () => {
  const { isAuthenticated } = useAuth();
  const { items } = useShoppingList();
  const t = useTranslations();
  const spendingQuery = useSpendingQuery(isAuthenticated && RECEIPTS_ENABLED);

  const months = useMemo(() => spendingQuery.data?.months ?? [], [spendingQuery.data]);
  const hasReceipts = RECEIPTS_ENABLED && isAuthenticated && months.length > 0;
  const showsInflation = hasReceipts && monthsOfReceipts(months, new Date()) >= INFLATION_MIN_MONTHS;
  const costQuery = useCostOverTimeQuery(showsInflation);
  const inflation = useMemo(() => personalInflation(costQuery.data?.weeks ?? []), [costQuery.data]);

  if (RECEIPTS_ENABLED && isAuthenticated && spendingQuery.isLoading) return <ScreenLoader />;

  return (
    <ScreenShell edges={['top']}>
      <ScrollView contentContainerClassName="gap-8 px-5 pb-8 pt-6">
        <View className="gap-2">
          <Text className="text-3xl font-semibold text-foreground">{t('Common.brand')}</Text>
          <Text className="text-base text-slate">{t('Home.greeting')}</Text>
        </View>

        {hasReceipts ? (
          <>
            <MyDealsCarousel />
            <MonthCompareCard comparison={compareMonths(months, new Date())} />
            <HomeListCard />
            {showsInflation && inflation.length > 0 ? <PersonalInflationCard points={inflation} /> : null}
            <DealsCarousel />
          </>
        ) : !RECEIPTS_ENABLED ? (
          <>
            {items.length > 0 ? (
              <HomeListCard />
            ) : (
              <View className="gap-4 rounded-card border border-line p-5">
                <View className="gap-2">
                  <Text className="text-xl font-semibold text-foreground">{t('Home.listTitle')}</Text>
                  <Text className="text-base text-slate">
                    {isAuthenticated ? t('Home.listTextAccount') : t('Home.listTextPhone')}
                  </Text>
                </View>
                <ActionButton label={t('Home.listAction')} onPress={() => router.navigate('/search')} />
                {!isAuthenticated ? (
                  <ActionButton label={t('Home.listSignIn')} variant="secondary" onPress={() => router.push('/login')} />
                ) : null}
              </View>
            )}
            <DealsCarousel />
            <View className="gap-3">
              <BrowseLinkButton title={t('Browse.brands')} text={t('Browse.brandsText')} onPress={() => router.push('/brands')} />
              <BrowseLinkButton title={t('Browse.chains')} text={t('Browse.chainsText')} onPress={() => router.push('/chains')} />
            </View>
          </>
        ) : (
          <>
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
            <DealsCarousel />
            <HomeListCard />
            <View className="gap-3">
              <BrowseLinkButton title={t('Browse.brands')} text={t('Browse.brandsText')} onPress={() => router.push('/brands')} />
              <BrowseLinkButton title={t('Browse.chains')} text={t('Browse.chainsText')} onPress={() => router.push('/chains')} />
            </View>
          </>
        )}
      </ScrollView>
    </ScreenShell>
  );
};

export default HomeScreen;
