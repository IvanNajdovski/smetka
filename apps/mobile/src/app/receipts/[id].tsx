import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';
import { hasWeighedLines, receiptAdditions, ReceiptTotalKindEnum, receiptTotalKind } from '@smetka/api-client';
import { WorthToday } from '@/components/discovery/worth-today';
import { ReceiptParseStatusEnum } from '@smetka/shared-types';
import { router, useLocalSearchParams } from 'expo-router';
import { FlatList, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { useCostOverTimeQuery, useDeleteReceiptMutation, useReceiptQuery } from '@/api/queries/receipts/receipts.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { ConfirmButton } from '@/components/buttons/confirm-button/confirm-button.component';
import { ReceiptLineCard } from '@/components/cards/receipt-line-card/receipt-line-card.component';
import { CostOverTimeChart } from '@/components/charts/cost-over-time-chart/cost-over-time-chart.component';
import { ParseStatusBadge } from '@/components/indicators/parse-status-badge/parse-status-badge.component';
import { ScreenLoader } from '@/components/indicators/screen-loader/screen-loader.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { formatDate, formatDenars, receiptPlace, TOTAL_LABEL_KEYS } from '@/utils/helpers/format.helpers';

const ReceiptDetailScreen = () => {
  const { locale } = useLocale();
  const t = useTranslations('Receipts');
  const { id } = useLocalSearchParams<{ id: string }>();
  const receiptQuery = useReceiptQuery(id);
  const costQuery = useCostOverTimeQuery(Boolean(receiptQuery.data), id);
  const tCost = useTranslations('CostChart');
  const deleteMutation = useDeleteReceiptMutation();

  const list = useShoppingList();
  const today = useTranslations('Today');
  const receipt = receiptQuery.data;

  if (receiptQuery.isLoading) {
    return <ScreenLoader />;
  }

  if (!receipt) {
    return (
      <View className="flex-1 bg-background px-5 py-6">
        <FormBanner tone="error">{t('detailLoadError')}</FormBanner>
      </View>
    );
  }

  const additions = receiptAdditions(receipt.lines, list.items);
  const totalKind = receiptTotalKind(receipt);
  const isOk = receipt.parseStatus === ReceiptParseStatusEnum.Ok;

  // a wrong scan: the receipt and its lines go, and spending is rebuilt
  const handleRemove = () => deleteMutation.mutate(receipt.id, { onSuccess: () => router.back() });

  return (
    <SafeAreaView edges={['bottom']} className="flex-1 bg-background">
      <FlatList
        data={receipt.lines}
        keyExtractor={(line) => line.id}
        contentContainerClassName="px-5 pb-6"
        ListHeaderComponent={
          <View className="gap-3 py-5">
            <View className="gap-1">
              <View className="flex-row items-start justify-between gap-3">
                <Text className="flex-1 text-lg font-medium text-foreground">
                  {receiptPlace(receipt) ?? t('unknownStore')}
                </Text>
                <ConfirmButton label={t('remove')} confirmLabel={t('removeConfirm')} onConfirm={handleRemove} />
              </View>
              <Text className="text-sm text-slate">
                {formatDate(receipt.purchasedAt)} · {t('receiptNumber', { number: receipt.receiptNumber })}
              </Text>
            </View>
            <View className="flex-row items-end justify-between">
              <View className="gap-1">
                <Text className="text-xs uppercase tracking-wide text-slate">
                  {t(TOTAL_LABEL_KEYS[totalKind])}
                </Text>
                {totalKind === ReceiptTotalKindEnum.Unknown ? null : (
                  <>
                    <Text className="text-3xl font-semibold text-foreground">{formatDenars(receipt.total, locale)}</Text>
                    <Text className="text-xs text-slate">
                      {t('vatIncluded', { amount: formatDenars(receipt.vatTotal, locale) })}
                    </Text>
                  </>
                )}
              </View>
              <ParseStatusBadge status={receipt.parseStatus} />
            </View>
            {isOk ? <WorthToday worth={receipt.worthToday} chainName={receipt.chainName} /> : null}
            {isOk && list.isSaved && additions.length ? (
              <View className="gap-1.5">
                <ActionButton
                  label={today('restore', { count: additions.length })}
                  onPress={() => {
                    list.addMany(additions);
                    router.navigate('/list');
                  }}
                />
                {hasWeighedLines(receipt.lines) ? (
                  <Text className="text-xs text-slate">{t('weighedLeftOut')}</Text>
                ) : null}
              </View>
            ) : null}
            {deleteMutation.isError ? <FormBanner tone="error">{t('deleteFailed')}</FormBanner> : null}
            {!isOk ? (
              <View className="gap-3">
                <FormBanner tone="warning">{t('notCountedBanner')}</FormBanner>
                <ActionButton label={t('scanAgain')} variant="secondary" onPress={() => router.push('/capture')} />
              </View>
            ) : null}
          </View>
        }
        renderItem={({ item }) => (
          <ReceiptLineCard line={item} receiptId={receipt.id} canMatch={Boolean(receipt.chainName)} />
        )}
        ListFooterComponent={
          costQuery.data && costQuery.data.weeks.length > 1 ? (
            <View className="pt-6">
              <CostOverTimeChart data={costQuery.data} title={tCost('titleOne')} />
            </View>
          ) : null
        }
        ListEmptyComponent={<Text className="py-6 text-center text-base text-slate">{t('noItems')}</Text>}
      />
    </SafeAreaView>
  );
};

export default ReceiptDetailScreen;
