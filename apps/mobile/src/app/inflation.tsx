import { useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { chainInflationRows, inflationMonths, personalInflation, signedPct } from '@smetka/api-client';
import { useTranslations } from 'use-intl';

import { useCostOverTimeQuery, useInflationByChainQuery } from '@/api/queries/receipts/receipts.queries';
import { ChainInflationRow } from '@/components/cards/chain-inflation-row/chain-inflation-row.component';
import { ScreenLoader } from '@/components/indicators/screen-loader/screen-loader.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { SegmentedControl } from '@/components/inputs/segmented-control/segmented-control.component';
import { ScreenShell } from '@/components/layouts/screen-shell/screen-shell.component';
import { useLocale } from '@/context/locale/useLocale.hook';

// My inflation, from Home's card: the user's own figure for the picked
// period, then the same products at every chain with enough of them
const InflationScreen = () => {
  const { locale } = useLocale();
  const t = useTranslations('Inflation');
  const costQuery = useCostOverTimeQuery(true);
  const byChainQuery = useInflationByChainQuery();
  const [picked, setPicked] = useState<string>();

  const periods = inflationMonths(byChainQuery.data);
  // the picked period can go once the data is asked for again
  const months = periods.find((m) => String(m) === picked) ?? periods[0];
  const rows = months === undefined ? [] : chainInflationRows(byChainQuery.data, months);
  const own = personalInflation(costQuery.data?.weeks ?? []).find((p) => p.months === months);
  const ownTone = !own || own.changePct === 0 ? 'text-foreground' : own.changePct > 0 ? 'text-danger' : 'text-teal';

  if (byChainQuery.isLoading) {
    return (
      <ScreenShell edges={['bottom']}>
        <ScreenLoader />
      </ScreenShell>
    );
  }

  return (
    <ScreenShell edges={['bottom']}>
      <ScrollView
        contentContainerClassName="gap-5 px-5 py-4"
        refreshControl={
          <RefreshControl
            refreshing={byChainQuery.isRefetching}
            onRefresh={() => {
              void byChainQuery.refetch();
              void costQuery.refetch();
            }}
          />
        }
      >
        {byChainQuery.isError ? <FormBanner tone="error">{t('loadFailed')}</FormBanner> : null}
        {byChainQuery.isSuccess && rows.length === 0 ? (
          <Text className="py-10 text-center text-base text-slate">{t('empty')}</Text>
        ) : null}
        {months !== undefined ? (
          <>
            {periods.length > 1 ? (
              <SegmentedControl
                label={t('period')}
                options={periods.map((m) => ({ value: String(m), label: t('months', { months: m }) }))}
                value={String(months)}
                onChange={setPicked}
              />
            ) : (
              <Text className="text-sm text-slate">{t('periodAgo', { months })}</Text>
            )}
            {own ? (
              <View accessible className="flex-row items-center gap-3 rounded-card border border-line p-4">
                <Text className="flex-1 text-base font-medium text-foreground">{t('ownBasket')}</Text>
                <Text className={`text-2xl font-semibold ${ownTone}`}>{signedPct(own.changePct, locale)}</Text>
              </View>
            ) : null}
            <View className="gap-4">
              <Text accessibilityRole="header" className="text-lg font-semibold text-foreground">
                {t('onlyAt')}
              </Text>
              {rows.map(({ chain, period }) => (
                <View key={chain.chainId} className="border-b border-line pb-4">
                  <ChainInflationRow chain={chain} period={period} totalProducts={byChainQuery.data?.products} />
                </View>
              ))}
              <Text className="text-xs leading-5 text-slate">{t('note')}</Text>
            </View>
          </>
        ) : null}
      </ScrollView>
    </ScreenShell>
  );
};

export default InflationScreen;
