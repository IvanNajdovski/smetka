import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useCostOverTimeQuery, useSpendingQuery } from '@/api/queries/receipts/receipts.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { ChainRail, DealSpotlight, Restock } from '@/components/discovery/discovery';
import { AppIcon } from '@/components/icons/app-icon/app-icon.component';
import { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';
import { useLocale } from '@/context/locale/useLocale.hook';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';
import { HomeListCard } from '@/components/cards/home-list-card/home-list-card.component';
import { MonthCompareCard } from '@/components/cards/month-compare-card/month-compare-card.component';
import { PersonalInflationCard } from '@/components/cards/personal-inflation-card/personal-inflation-card.component';
import { DealsCarousel } from '@/components/carousels/deals-carousel/deals-carousel.component';
import { MyDealsCarousel } from '@/components/carousels/my-deals-carousel/my-deals-carousel.component';
import { ScreenShell } from '@/components/layouts/screen-shell/screen-shell.component';
import { useAuth } from '@/context/auth/useAuth.hook';
import { RECEIPTS_ENABLED } from '@/utils/constants/features.constants';
import { compareMonths, INFLATION_MIN_MONTHS, monthsOfReceipts, personalInflation } from '@/utils/helpers/home.helpers';

// Home: today's date and greeting, the barcode scanner and search, the open
// shopping list while it has unbought lines, the promotions and the chains.
// Signed in with receipts: deals on my products, restock, this month vs the
// last and personal inflation. While receipts are off (RECEIPTS_ENABLED) an
// empty list gets an invitation to start one (signed out, with sign-in for
// several lists) instead of the receipt invitation.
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

  const { locale } = useLocale();
  const hasTrip = items.some((item) => !item.checked);
  const now = new Date();

  return (
    <ScreenShell edges={['top']}>
      <ScrollView contentContainerClassName="gap-8 px-5 pb-8 pt-6">
        <View className="gap-4">
          <View className="flex-row items-center justify-between">
            <View className="flex-1 gap-1">
              <Text className="text-sm font-medium uppercase tracking-wide text-teal">
                {now.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' })}
              </Text>
              <Text className="text-3xl font-semibold text-foreground">
                {t(now.getHours() < 12 ? 'Today.morning' : now.getHours() < 18 ? 'Today.day' : 'Today.evening')}
              </Text>
            </View>
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={t('Today.barcode')}
              onPress={() => router.push('/scan')}
              className="rounded-full bg-teal-soft p-3"
            >
              <AppIcon name={AppIconEnum.Camera} size={26} token="teal" />
            </Pressable>
          </View>
          <Pressable
            accessibilityRole="link"
            onPress={() => router.navigate('/search')}
            className="flex-row items-center gap-3 rounded-xl border border-line bg-surface p-4"
          >
            <AppIcon name={AppIconEnum.Search} size={22} token="slate" />
            <Text className="flex-1 text-base text-slate">{t('Search.label')}</Text>
          </Pressable>
        </View>
        {hasTrip ? <HomeListCard /> : null}
        <DealSpotlight />
        {hasReceipts ? <MyDealsCarousel /> : null}
        {hasReceipts ? <Restock products={spendingQuery.data?.topProducts ?? []} /> : null}
        <ChainRail />
        <DealsCarousel />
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
          items.length === 0 ? (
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
        {items.length > 0 && !hasTrip ? <HomeListCard /> : null}
      </ScrollView>
    </ScreenShell>
  );
};

export default HomeScreen;
