import { ChainRail } from '@/components/discovery/discovery';
import { useSpendingQuery } from '@/api/queries/receipts/receipts.queries';
import { MonthCompareCard } from '@/components/cards/month-compare-card/month-compare-card.component';
import { compareMonths } from '@/utils/helpers/home.helpers';
import { WorthToday } from '@/components/discovery/worth-today';
import { router } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { AccountError } from '@/components/indicators/account-error/account-error.component';
import { AppSettings } from '@/components/layouts/app-settings/app-settings.component';
import { LegalLinks } from '@/components/layouts/legal-links/legal-links.component';
import { MoreLinks } from '@/components/layouts/more-links/more-links.component';
import { ScreenShell } from '@/components/layouts/screen-shell/screen-shell.component';
import { useAuth } from '@/context/auth/useAuth.hook';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';
import { RECEIPTS_ENABLED } from '@/utils/constants/features.constants';

// The More tab, where the header's account button leads: who is signed in
// (or how to), then Deals, Map, Favourites and Chains, the lists, and the
// app's settings. Signed out, the top says what an account adds (several
// lists, the same lists on smetka.mk, shared from there). Receipts and Spending
// only show while receipts are on (RECEIPTS_ENABLED).
const MeScreen = () => {
  const { isAuthenticated, isUserFailed, user, signOut } = useAuth();
  const { items, isSaved, lists, currentListId } = useShoppingList();
  const t = useTranslations('Me');
  const tList = useTranslations('List');

  // receipts off: no spending request, so the receipt cards below stay empty
  const { data } = useSpendingQuery(isAuthenticated && RECEIPTS_ENABLED);
  const links = [
    ...(RECEIPTS_ENABLED
      ? [
          { label: t('receipts'), onPress: () => router.push('/receipts') },
          { label: t('spending'), onPress: () => router.push('/spending') },
        ]
      : []),
  ];
  const openName = (isSaved && lists.find((list) => list.id === currentListId)?.name) || tList('title');

  // the shopping lists at a glance; opens the List tab
  const listsSummary = (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.navigate('/list')}
      className="flex-row items-center justify-between gap-3 rounded-card border border-line px-4 py-4 active:bg-surface"
    >
      <View className="flex-1 gap-1">
        <Text className="text-base font-medium text-foreground">
          {isSaved ? t('listsTitle', { count: lists.length }) : tList('title')}
        </Text>
        <Text className="text-sm text-slate">
          {isSaved
            ? t('listsOpen', { name: openName, count: items.length })
            : `${tList('count', { count: items.length })} · ${tList('savedOnPhone')}`}
        </Text>
      </View>
      <Text className="text-base text-slate">›</Text>
    </Pressable>
  );

  return (
    <ScreenShell title={t('title')} edges={['top']}>
      <ScrollView contentContainerClassName="gap-8 px-5 pb-8">
        {isAuthenticated ? (
          <Text className="text-base text-foreground">{t('signedInAs', { email: user?.email ?? '' })}</Text>
        ) : isUserFailed ? (
          <AccountError />
        ) : (
          <View className="gap-4">
            <View className="gap-1">
              <Text className="text-lg font-semibold text-foreground">{t('signedOutTitle')}</Text>
              <Text className="text-base text-slate">{RECEIPTS_ENABLED ? t('signedOutText') : t('signedOutListsText')}</Text>
            </View>
            <ActionButton label={t('signIn')} onPress={() => router.push('/login')} />
            <ActionButton label={t('createAccount')} variant="secondary" onPress={() => router.push('/register')} />
          </View>
        )}
        <MoreLinks />
        {isAuthenticated ? (
          <View className="gap-3">
            {listsSummary}
            <Text className="text-sm text-slate">{t('listsHint')}</Text>
            {data?.months.length ? <MonthCompareCard comparison={compareMonths(data.months, new Date())} /> : null}
            <WorthToday worth={data?.worthToday} />
            {links.length > 0 ? (
              <View className="rounded-card border border-line">
                {links.map((link, index) => (
                  <Pressable
                    key={link.label}
                    accessibilityRole="button"
                    onPress={link.onPress}
                    className={`flex-row items-center justify-between px-4 py-4 active:bg-surface ${index > 0 ? 'border-t border-line' : ''}`}
                  >
                    <Text className="text-base text-foreground">{link.label}</Text>
                    <Text className="text-base text-slate">›</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>
        ) : isUserFailed ? null : (
          listsSummary
        )}

        <ChainRail edit />
        <AppSettings />

        {isAuthenticated || isUserFailed ? (
          <ActionButton label={t('signOut')} variant="secondary" onPress={() => void signOut()} />
        ) : null}
        {isAuthenticated ? (
          <Pressable
            accessibilityRole="link"
            hitSlop={8}
            onPress={() => router.push('/delete-account')}
            className="-mt-3 self-center py-2"
          >
            <Text className="text-sm text-slate">{t('deleteAccount')}</Text>
          </Pressable>
        ) : null}
        <LegalLinks />
      </ScrollView>
    </ScreenShell>
  );
};

export default MeScreen;
