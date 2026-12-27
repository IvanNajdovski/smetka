import { groupReceiptsByMonth } from '@smetka/api-client';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, RefreshControl, SectionList, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useReceiptsInfiniteQuery, useSpendingQuery } from '@/api/queries/receipts/receipts.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { MonthCompareCard } from '@/components/cards/month-compare-card/month-compare-card.component';
import { ReceiptCard } from '@/components/cards/receipt-card/receipt-card.component';
import { AccountError } from '@/components/indicators/account-error/account-error.component';
import { ScreenLoader } from '@/components/indicators/screen-loader/screen-loader.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { FilterChips } from '@/components/inputs/filter-chips/filter-chips.component';
import { SearchInput } from '@/components/inputs/search-input/search-input.component';
import { HeaderActions } from '@/components/layouts/header-actions/header-actions.component';
import { ScreenShell } from '@/components/layouts/screen-shell/screen-shell.component';
import { useAuth } from '@/context/auth/useAuth.hook';
import { useLocale } from '@/context/locale/useLocale.hook';
import { useDebounce } from '@/hooks/use-debounce/use-debounce.hook';
import { formatDenars, formatMonth, monthOf } from '@/utils/helpers/format.helpers';
import { compareMonths } from '@/utils/helpers/home.helpers';

// This month against the last (opens Spending), then every scanned receipt under its month, with what that month's checked
// receipts come to (the server's sum, not just the loaded ones)
const AccountReceipts = () => {
  const { locale } = useLocale();
  const t = useTranslations('Receipts');
  const [search, setSearch] = useState('');
  const [chainId, setChainId] = useState<string>();
  const q = useDebounce(search.trim(), 300);
  const isFiltered = Boolean(q || chainId);
  const receiptsQuery = useReceiptsInfiniteQuery(true, { q: q || undefined, chainId });
  const chains = receiptsQuery.data?.pages[0]?.chains ?? [];
  const spendingQuery = useSpendingQuery();

  const sections = useMemo(
    () =>
      groupReceiptsByMonth(receiptsQuery.data?.pages.flatMap((page) => page.items) ?? [], (r) => monthOf(r.purchasedAt)),
    [receiptsQuery.data],
  );

  const handleEndReached = () => {
    if (receiptsQuery.hasNextPage && !receiptsQuery.isFetchingNextPage) {
      void receiptsQuery.fetchNextPage();
    }
  };

  if (receiptsQuery.isLoading) {
    return <ScreenLoader />;
  }

  return (
    <View className="flex-1">
      {receiptsQuery.isError ? (
        <View className="px-5 pb-3">
          <FormBanner tone="error">{t('loadError')}</FormBanner>
        </View>
      ) : null}
      {sections.length > 0 || search || chainId ? (
        <View className="gap-3 pb-1">
          <View className="px-5">
            <SearchInput label={t('search')} value={search} onChange={setSearch} />
          </View>
          {chains.length > 1 ? (
            <View>
              <FilterChips
                label={t('storeFilter')}
                options={[{ label: t('allStores') }, ...chains.map((c) => ({ value: c.id, label: c.name }))]}
                value={chainId}
                onChange={setChainId}
              />
            </View>
          ) : null}
        </View>
      ) : null}
      <SectionList
        sections={sections}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => {
          // a month's whole spending, so not over a filtered list
          const spent = isFiltered ? undefined : spendingQuery.data?.months.find((m) => m.month === section.month);
          return (
            <View className="flex-row flex-wrap items-baseline justify-between gap-x-3 pt-1">
              <Text accessibilityRole="header" className="text-base font-semibold text-foreground">
                {formatMonth(section.month, locale)}
              </Text>
              {spent ? (
                <Text className="text-sm text-slate">
                  {formatDenars(spent.total, locale)} · {t('monthReceipts', { count: spent.receiptCount })}
                </Text>
              ) : null}
            </View>
          );
        }}
        keyExtractor={(receipt) => receipt.id}
        contentContainerClassName="flex-grow gap-3 px-5 py-4"
        renderItem={({ item }) => (
          <ReceiptCard receipt={item} onPress={() => router.push({ pathname: '/receipts/[id]', params: { id: item.id } })} />
        )}
        onEndReached={handleEndReached}
        onEndReachedThreshold={0.5}
        refreshControl={
          <RefreshControl
            refreshing={receiptsQuery.isRefetching && !receiptsQuery.isFetchingNextPage}
            onRefresh={() => {
              void receiptsQuery.refetch();
              void spendingQuery.refetch();
            }}
          />
        }
        ListHeaderComponent={
          sections.length > 0 && !isFiltered ? (
            <View className="gap-3">
              {spendingQuery.data?.months.length ? (
                <MonthCompareCard comparison={compareMonths(spendingQuery.data.months, new Date())} />
              ) : null}
              <ActionButton label={t('scan')} onPress={() => router.push('/capture')} />
            </View>
          ) : null
        }
        ListFooterComponent={
          receiptsQuery.isFetchingNextPage ? <ActivityIndicator className="py-4 text-teal" /> : null
        }
        ListEmptyComponent={
          receiptsQuery.isError ? null : isFiltered ? (
            <Text className="py-10 text-center text-base text-slate">{t('noResults')}</Text>
          ) : (
            <View className="flex-1 items-center justify-center gap-4 px-6">
              <Text className="text-center text-xl font-semibold text-foreground">{t('emptyTitle')}</Text>
              <Text className="text-center text-base text-slate">{t('emptyText')}</Text>
              <ActionButton label={t('scan')} onPress={() => router.push('/capture')} />
            </View>
          )
        }
      />
    </View>
  );
};

// The Receipts tab, open to all: signed out it says what an account does here
const ReceiptsScreen = () => {
  const { isAuthenticated, isUserFailed } = useAuth();
  const t = useTranslations();

  return (
    <ScreenShell title={t('Receipts.title')} headerRight={<HeaderActions hasAccount />} edges={['top']}>
      {isAuthenticated ? (
        <AccountReceipts />
      ) : isUserFailed ? (
        <View className="px-5 py-4">
          <AccountError />
        </View>
      ) : (
        <View className="flex-1 justify-center gap-4 px-6">
          <Text className="text-center text-xl font-semibold text-foreground">{t('Receipts.signedOutTitle')}</Text>
          <Text className="text-center text-base text-slate">{t('Receipts.signedOutText')}</Text>
          <ActionButton label={t('Me.signIn')} onPress={() => router.push('/login')} />
          <ActionButton label={t('Me.createAccount')} variant="secondary" onPress={() => router.push('/register')} />
        </View>
      )}
    </ScreenShell>
  );
};

export default ReceiptsScreen;
