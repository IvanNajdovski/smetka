import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';
import { groupLinesByCategory, hasWeighedLines, MATCHED_OPEN_MAX, receiptAdditions, ReceiptTotalKindEnum, receiptTotalKind } from '@smetka/api-client';
import { WorthToday } from '@/components/discovery/worth-today';
import { ReceiptParseStatusEnum } from '@smetka/shared-types';
import type { IReceiptLineWithProduct } from '@smetka/shared-types';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { FlatList, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { useCostOverTimeQuery, useDeleteReceiptMutation, useReceiptQuery } from '@/api/queries/receipts/receipts.queries';
import { AccordionButton } from '@/components/buttons/accordion-button/accordion-button.component';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { ConfirmButton } from '@/components/buttons/confirm-button/confirm-button.component';
import { ReceiptLineCard } from '@/components/cards/receipt-line-card/receipt-line-card.component';
import { CostOverTimeChart } from '@/components/charts/cost-over-time-chart/cost-over-time-chart.component';
import { ParseStatusBadge } from '@/components/indicators/parse-status-badge/parse-status-badge.component';
import { ScreenLoader } from '@/components/indicators/screen-loader/screen-loader.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { ViewModeToggle } from '@/components/navigation/view-mode-toggle/view-mode-toggle.component';
import { ProductViewModeEnum } from '@/components/navigation/view-mode-toggle/view-mode-toggle.constants';
import { useLocale } from '@/context/locale/useLocale.hook';
import { formatDate, formatDenars, receiptPlace, TOTAL_LABEL_KEYS } from '@/utils/helpers/format.helpers';
import { localName } from '@/utils/helpers/locale-name.helpers';

// the lines without a product, before the departments
const UNMATCHED_KEY = 'unmatched';

type TRow =
  | { key: string; line: IReceiptLineWithProduct }
  | { key: string; heading: string; total: number; isOpen: boolean };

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

  // unset: a longer receipt starts folded, so what it costs elsewhere is in reach
  const [isOpenChosen, setIsOpenChosen] = useState<boolean>();
  const [view, setView] = useState(ProductViewModeEnum.Categories);
  // departments start open on a short receipt, closed on a longer one
  const [toggledGroups, setToggledGroups] = useState<string[]>([]);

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

  const isShort = receipt.lines.length <= MATCHED_OPEN_MAX;
  const isLinesOpen = isOpenChosen ?? isShort;
  const unmatched = receipt.lines.filter((line) => !line.goldProductId);
  const departments = groupLinesByCategory(receipt.lines.filter((line) => line.goldProductId));
  const isGrouped = view === ProductViewModeEnum.Categories && departments.length > 1;
  const groups = [
    ...groupLinesByCategory(unmatched).map((group) => ({
      ...group,
      key: UNMATCHED_KEY,
      heading: t('notMatched', { count: group.lines.length }),
    })),
    ...departments.map((group) => ({
      ...group,
      heading: `${
        group.category
          ? localName(locale, { mk: group.category.name, en: group.category.nameEn, sq: group.category.nameSq })
          : t('otherCategory')
      } (${group.lines.length})`,
    })),
  ];
  const toRow = (line: IReceiptLineWithProduct): TRow => ({ key: line.id, line });
  const rows: TRow[] = !isLinesOpen
    ? []
    : isGrouped
      ? groups.flatMap(({ key, heading, total, lines }) => {
          const isOpen = (isShort || key === UNMATCHED_KEY) !== toggledGroups.includes(key);
          return [{ key, heading, total, isOpen }, ...(isOpen ? lines.map(toRow) : [])];
        })
      : receipt.lines.map(toRow);
  const toggleGroup = (key: string) =>
    setToggledGroups((keys) => (keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key]));

  // a wrong scan: the receipt and its lines go, and spending is rebuilt
  const handleRemove = () => deleteMutation.mutate(receipt.id, { onSuccess: () => router.back() });

  return (
    <SafeAreaView edges={['bottom']} className="flex-1 bg-background">
      <FlatList
        data={rows}
        keyExtractor={(row) => row.key}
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
            {receipt.lines.length > 0 ? (
              <View className="flex-row items-center border-b border-line">
                <AccordionButton
                  label={t('productsCount', { count: receipt.lines.length })}
                  isOpen={isLinesOpen}
                  onToggle={() => setIsOpenChosen(!isLinesOpen)}
                />
                {/* over the heading, left of its arrow, so opening moves neither */}
                {isLinesOpen && departments.length > 1 ? (
                  <View className="absolute right-8">
                    <ViewModeToggle value={view} onChange={setView} />
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>
        }
        renderItem={({ item }) =>
          'line' in item ? (
            <ReceiptLineCard line={item.line} receiptId={receipt.id} canMatch={Boolean(receipt.chainName)} />
          ) : (
            <View className="flex-row border-b border-line">
              <AccordionButton
                label={item.heading}
                detail={formatDenars(item.total, locale)}
                isOpen={item.isOpen}
                onToggle={() => toggleGroup(item.key)}
              />
            </View>
          )
        }
        ListFooterComponent={
          costQuery.data && costQuery.data.weeks.length > 1 ? (
            <View className="pt-6">
              <CostOverTimeChart data={costQuery.data} title={tCost('titleOne')} />
            </View>
          ) : null
        }
        ListEmptyComponent={
          receipt.lines.length === 0 ? (
            <Text className="py-6 text-center text-base text-slate">{t('noItems')}</Text>
          ) : null
        }
      />
    </SafeAreaView>
  );
};

export default ReceiptDetailScreen;
