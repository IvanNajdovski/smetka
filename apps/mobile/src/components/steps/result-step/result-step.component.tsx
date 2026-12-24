import { ReceiptTotalKindEnum, receiptTotalKind } from '@smetka/api-client';
import { ReceiptParseStatusEnum } from '@smetka/shared-types';
import { useMemo, useState } from 'react';
import { FlatList, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useReceiptQuery } from '@/api/queries/receipts/receipts.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { ReceiptLineCard } from '@/components/cards/receipt-line-card/receipt-line-card.component';
import { ScreenLoader } from '@/components/indicators/screen-loader/screen-loader.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { formatDate, formatDenars, receiptPlace, TOTAL_LABEL_KEYS } from '@/utils/helpers/format.helpers';

import type { IResultStepProps } from './result-step.types';

// The scanned receipt before Save (apps/web's scan modal): its place, total
// and lines; an unmatched line can be matched by hand, matched products
// start ticked and Save follows the ticked ones. A receipt whose lines
// don't add up can still be saved, but stays out of spending; a sharper
// retake replaces it.
export const ResultStep = ({ receipt, isSaving, hasSaveError, onSave, onSaved, onRetake }: IResultStepProps) => {
  const { locale } = useLocale();
  const t = useTranslations('Capture');
  const tReceipts = useTranslations('Receipts');
  const receiptQuery = useReceiptQuery(receipt.id);

  const [unticked, setUnticked] = useState<string[]>([]);

  const detail = receiptQuery.data;
  const tickedIds = useMemo(
    () =>
      [...new Set((detail?.lines ?? []).map((line) => line.goldProductId).filter((id): id is string => Boolean(id)))].filter(
        (id) => !unticked.includes(id),
      ),
    [detail, unticked],
  );
  const isOk = receipt.parseStatus === ReceiptParseStatusEnum.Ok;

  const toggle = (id: string) =>
    setUnticked((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

  const handleSave = async () => {
    if (await onSave(unticked)) onSaved(tickedIds.length > 0);
  };

  if (receiptQuery.isLoading) return <ScreenLoader />;

  if (!detail) {
    return (
      <View className="gap-3 px-5 py-6">
        <FormBanner tone="error">{tReceipts('detailLoadError')}</FormBanner>
        <ActionButton label={t('retake')} variant="secondary" onPress={onRetake} />
      </View>
    );
  }

  const totalKind = receiptTotalKind(detail);

  return (
    <View className="flex-1">
      <FlatList
        data={detail.lines}
        keyExtractor={(line) => line.id}
        contentContainerClassName="px-5 pb-6"
        ListHeaderComponent={
          <View className="gap-3 pb-2">
            <View className="gap-1">
              <Text className="text-lg font-medium text-foreground">
                {receiptPlace(detail) ?? tReceipts('unknownStore')}
              </Text>
              <Text className="text-sm text-slate">
                {formatDate(detail.purchasedAt)} · {tReceipts('receiptNumber', { number: detail.receiptNumber })}
              </Text>
            </View>
            <View className="gap-1">
              <Text className="text-xs uppercase tracking-wide text-slate">{tReceipts(TOTAL_LABEL_KEYS[totalKind])}</Text>
              {totalKind === ReceiptTotalKindEnum.Unknown ? null : (
                <Text className="text-3xl font-semibold text-foreground">{formatDenars(detail.total, locale)}</Text>
              )}
            </View>
            {receipt.saved ? (
              <FormBanner tone="success">{t('savedBefore')}</FormBanner>
            ) : !isOk ? (
              <FormBanner tone="warning">
                {receipt.parseStatus === ReceiptParseStatusEnum.TotalMismatch ? t('scanMismatch') : t('manual')}
              </FormBanner>
            ) : null}
            {detail.matchedCount > 0 ? <Text className="text-xs text-slate">{t('heartHint')}</Text> : null}
          </View>
        }
        renderItem={({ item }) => (
          <ReceiptLineCard
            line={item}
            receiptId={detail.id}
            canMatch={Boolean(detail.chainName)}
            isSelected={item.goldProductId ? !unticked.includes(item.goldProductId) : undefined}
            onToggleSelected={item.goldProductId ? () => toggle(item.goldProductId as string) : undefined}
          />
        )}
        ListEmptyComponent={<Text className="py-6 text-center text-base text-slate">{tReceipts('noItems')}</Text>}
      />
      <View className="gap-3 border-t border-line px-5 pt-3">
        {hasSaveError ? <FormBanner tone="error">{t('saveFailed')}</FormBanner> : null}
        <ActionButton
          label={tickedIds.length > 0 ? t('saveFollow', { count: tickedIds.length }) : t('save')}
          loading={isSaving}
          loadingLabel={t('saving')}
          onPress={() => void handleSave()}
        />
        {!isOk ? <ActionButton label={t('retake')} variant="secondary" disabled={isSaving} onPress={onRetake} /> : null}
      </View>
    </View>
  );
};
