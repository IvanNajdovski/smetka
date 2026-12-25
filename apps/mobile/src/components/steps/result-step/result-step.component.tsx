import {
  FOLLOW_ALL,
  isPicked,
  MATCHED_OPEN_MAX,
  openReviewLine,
  receiptGap,
  ReceiptTotalKindEnum,
  receiptTotalKind,
  REVIEW_START,
  scanReview,
  togglePicked,
  toggleReviewLine,
} from '@smetka/api-client';
import { ReceiptParseStatusEnum } from '@smetka/shared-types';
import { useState } from 'react';
import { FlatList, Pressable, Switch, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useReceiptQuery } from '@/api/queries/receipts/receipts.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { ReceiptLineCard } from '@/components/cards/receipt-line-card/receipt-line-card.component';
import { AppIcon } from '@/components/icons/app-icon/app-icon.component';
import { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';
import { ChainLogo } from '@/components/indicators/chain-logo/chain-logo.component';
import { ParseStatusBadge } from '@/components/indicators/parse-status-badge/parse-status-badge.component';
import { ScreenLoader } from '@/components/indicators/screen-loader/screen-loader.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { ReceiptPhotoStrip } from '@/components/lists/receipt-photo-strip/receipt-photo-strip.component';
import { ScannedText } from '@/components/lists/scanned-text/scanned-text.component';
import { ReceiptPhotoModal } from '@/components/modals/receipt-photo-modal/receipt-photo-modal.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { formatDate, formatDenars, TOTAL_LABEL_KEYS } from '@/utils/helpers/format.helpers';

import type { IResultStepProps } from './result-step.types';

// Review, the one check before Save (apps/web's scan modal): the store,
// total and one switch for My products, then the lines still without a
// product (one open at a time), then the matched ones (folded on a longer
// receipt). When the
// total doesn't check out, a new photo is the main button and Save the second.
export const ResultStep = ({ receipt, photoUris, scannedLines, isSaving, hasSaveError, onSave, onRetake }: IResultStepProps) => {
  const { locale } = useLocale();
  const t = useTranslations('Capture');
  const tReceipts = useTranslations('Receipts');
  const { data: detail, isLoading } = useReceiptQuery(receipt.id);

  const [pick, setPick] = useState(FOLLOW_ALL);
  const [review, setReview] = useState(REVIEW_START);
  const [isMatchedToggled, setIsMatchedToggled] = useState(false);
  const [previewIndex, setPreviewIndex] = useState<number>();

  if (isLoading) return <ScreenLoader />;

  if (!detail) {
    return (
      <View className="gap-3 px-5 py-6">
        <FormBanner tone="error">{tReceipts('detailLoadError')}</FormBanner>
        <ActionButton label={t('retake')} variant="secondary" onPress={onRetake} />
      </View>
    );
  }

  const { unmatched, matched, productCount, pickedCount, notFollowed } = scanReview(detail, pick);
  const isOk = receipt.parseStatus === ReceiptParseStatusEnum.Ok;
  const totalKind = receiptTotalKind(detail);
  // the logo says the chain
  const place = detail.chainName
    ? detail.storeName !== detail.chainName
      ? detail.storeName
      : undefined
    : tReceipts('unknownStore');
  const unmatchedIds = unmatched.map((line) => line.id);
  const openLine = openReviewLine(review, unmatchedIds);
  const { linesTotal, gap } = receiptGap(detail);
  // matching a line by hand mustn't fold or open the list, so it goes by all lines
  const isMatchedOpen = detail.lines.length <= MATCHED_OPEN_MAX !== isMatchedToggled;

  const problem =
    receipt.saved || isOk
      ? undefined
      : receipt.parseStatus === ReceiptParseStatusEnum.TotalMismatch
        ? t(gap > 0 ? 'gapMissing' : 'gapExtra', {
            gap: formatDenars(Math.abs(gap), locale),
            lines: formatDenars(linesTotal, locale),
            total: formatDenars(detail.total, locale),
          })
        : t('manual');

  const save = (label: string, variant: 'primary' | 'secondary') => (
    <ActionButton
      label={label}
      variant={variant}
      loading={isSaving}
      loadingLabel={t('saving')}
      onPress={() => onSave(notFollowed)}
    />
  );

  const matchedHeader =
    productCount > 0 ? (
      <View className="gap-3 pt-5">
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: isMatchedOpen }}
          onPress={() => setIsMatchedToggled((toggled) => !toggled)}
          className="min-h-11 flex-row items-center justify-between gap-3 border-b border-line active:opacity-70"
        >
          <Text className="text-base font-semibold text-foreground">{t('matchedTitle', { count: matched.length })}</Text>
          <AppIcon name={isMatchedOpen ? AppIconEnum.ChevronDown : AppIconEnum.ChevronRight} token="slate" size={20} />
        </Pressable>
      </View>
    ) : null;

  return (
    <View className="flex-1">
      <FlatList
        data={isMatchedOpen ? matched : []}
        keyExtractor={(line) => line.id}
        contentContainerClassName="px-5 pb-6"
        ListHeaderComponent={
          <View>
            <View className="gap-3">
              <View className="flex-row items-center gap-3">
                {detail.chainName ? (
                  <ChainLogo
                    size={36}
                    chain={{ name: detail.chainName, logoUrl: detail.chainLogoUrl, logoOnDark: detail.chainLogoOnDark }}
                  />
                ) : null}
                {/* the day on its own line, so a long store name isn't followed by half a date */}
                <View className="flex-1">
                  {place ? <Text className="text-sm text-slate">{place}</Text> : null}
                  <Text className="text-sm text-slate">{formatDate(detail.purchasedAt)}</Text>
                </View>
                <ParseStatusBadge status={receipt.parseStatus} />
              </View>
              <View className="flex-row flex-wrap items-baseline gap-x-3">
                {totalKind === ReceiptTotalKindEnum.Unknown ? null : (
                  <Text className="text-3xl font-semibold text-foreground">{formatDenars(detail.total, locale)}</Text>
                )}
                <Text className="text-sm text-slate">
                  {totalKind === ReceiptTotalKindEnum.Estimated ? `${tReceipts(TOTAL_LABEL_KEYS[totalKind])} · ` : ''}
                  {tReceipts('items', { count: detail.lines.length })}
                </Text>
              </View>
              {productCount > 0 ? (
                <View className="flex-row items-center justify-between gap-3">
                  <View className="flex-1 gap-0.5">
                    <Text className="text-base text-foreground">{t('addToMine')}</Text>
                    <Text className="text-xs text-slate">
                      {pickedCount > 0 && pickedCount < productCount
                        ? `${t('addToMineSome', { picked: pickedCount, count: productCount })} `
                        : ''}
                      {t('addToMineHint')}
                    </Text>
                  </View>
                  <Switch
                    accessibilityLabel={t('addToMine')}
                    value={pickedCount > 0}
                    onValueChange={(value) => setPick({ isAll: value, except: [] })}
                  />
                </View>
              ) : null}
              <ReceiptPhotoStrip uris={photoUris} onOpen={setPreviewIndex} />
              {receipt.saved ? <FormBanner tone="success">{t('savedBefore')}</FormBanner> : null}
              {problem ? (
                <FormBanner tone="warning">
                  {problem} {t('notCounted')}
                  {scannedLines.length > 0 ? ` ${t('tryGemini')}` : ''}
                </FormBanner>
              ) : null}
            </View>
            {unmatched.length > 0 ? (
              <View className="pt-5">
                <Text accessibilityRole="header" className="text-base font-semibold text-foreground">
                  {t('toReview', { count: unmatched.length })}
                </Text>
                <Text className="text-xs text-slate">{t('toReviewHint')}</Text>
                {unmatched.map((line) => (
                  <ReceiptLineCard
                    key={line.id}
                    line={line}
                    receiptId={detail.id}
                    canMatch={Boolean(detail.chainName)}
                    picking={{
                      isOpen: openLine === line.id,
                      onToggle: () => setReview(toggleReviewLine(review, unmatchedIds, line.id)),
                    }}
                  />
                ))}
              </View>
            ) : null}
            {matchedHeader}
          </View>
        }
        renderItem={({ item }) => (
          <ReceiptLineCard
            line={item}
            receiptId={detail.id}
            canMatch={Boolean(detail.chainName)}
            selection={{
              isSelected: isPicked(pick, item.goldProductId as string),
              onToggle: () => setPick(togglePicked(pick, item.goldProductId as string)),
            }}
          />
        )}
        ListEmptyComponent={
          detail.lines.length === 0 ? (
            <Text className="py-6 text-center text-base text-slate">{tReceipts('noItems')}</Text>
          ) : null
        }
        ListFooterComponent={
          scannedLines.length > 0 ? (
            <View className="pt-4">
              <ScannedText lines={scannedLines} />
            </View>
          ) : null
        }
      />
      <View className="gap-3 border-t border-line px-5 pt-3">
        {hasSaveError ? <FormBanner tone="error">{t('saveFailed')}</FormBanner> : null}
        {problem ? (
          <>
            <ActionButton label={t('retake')} disabled={isSaving} onPress={onRetake} />
            {save(t('saveAnyway'), 'secondary')}
          </>
        ) : (
          save(t('save'), 'primary')
        )}
      </View>
      <ReceiptPhotoModal uris={photoUris} index={previewIndex} onClose={() => setPreviewIndex(undefined)} />
    </View>
  );
};
