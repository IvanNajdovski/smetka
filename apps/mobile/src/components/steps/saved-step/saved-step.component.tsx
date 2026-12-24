import { bestReceiptSaving, ReceiptTotalKindEnum, receiptTotalKind, scanReview, FOLLOW_ALL } from '@smetka/api-client';
import { ReceiptParseStatusEnum } from '@smetka/shared-types';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useReceiptQuery } from '@/api/queries/receipts/receipts.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { AppIcon } from '@/components/icons/app-icon/app-icon.component';
import { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';
import { useLocale } from '@/context/locale/useLocale.hook';
import { formatDenars } from '@/utils/helpers/format.helpers';

import type { ISavedStepProps } from './saved-step.types';

// After Save: what the scan gave. A saving shows only when another chain's
// prices today support one (bestReceiptSaving), with what it compares.
export const SavedStep = ({ receiptId, addedCount, onView, onOpenMine, onScanAnother }: ISavedStepProps) => {
  const { locale } = useLocale();
  const t = useTranslations('Capture');

  // asked for again by Save: today's prices are worked out for saved receipts
  const { data: receipt } = useReceiptQuery(receiptId);
  const saving = bestReceiptSaving(receipt?.worthToday);
  const { productCount } = scanReview(receipt, FOLLOW_ALL);
  const hasTotal = receipt && receiptTotalKind(receipt) !== ReceiptTotalKindEnum.Unknown;

  return (
    <View className="flex-1">
      <ScrollView contentContainerClassName="flex-grow items-center justify-center gap-6 px-5 py-6">
        <View className="h-16 w-16 items-center justify-center rounded-full bg-teal-soft">
          <AppIcon name={AppIconEnum.Check} token="teal" size={32} />
        </View>
        <View className="items-center gap-1">
          <Text accessibilityRole="header" className="text-xl font-semibold text-foreground">
            {t('savedTitle')}
          </Text>
          {hasTotal ? (
            <Text className="text-xl font-semibold text-foreground">{formatDenars(receipt.total, locale)}</Text>
          ) : null}
          {receipt && receipt.parseStatus !== ReceiptParseStatusEnum.Ok ? (
            <Text className="text-center text-sm text-slate">{t('savedNotCounted')}</Text>
          ) : null}
        </View>
        <View className="w-full gap-3">
          {productCount > 0 ? (
            <Text className="text-center text-base text-foreground">{t('savedMatched', { count: productCount })}</Text>
          ) : null}
          {addedCount > 0 ? (
            <Pressable accessibilityRole="link" onPress={onOpenMine} className="min-h-11 justify-center active:opacity-70">
              <Text className="text-center text-base font-medium text-teal">{t('savedAdded', { count: addedCount })} →</Text>
            </Pressable>
          ) : null}
          {saving ? (
            <View className="gap-0.5 rounded-card bg-teal-soft p-4">
              <Text className="text-center text-base font-semibold text-foreground">
                {t.rich('savedSaving', {
                  amount: formatDenars(saving.saving, locale),
                  store: saving.name,
                  big: (chunks) => (
                    <Text className="text-4xl font-bold text-teal">
                      {chunks}
                      {'\n'}
                    </Text>
                  ),
                })}
              </Text>
              <Text className="text-center text-xs text-ink-2">
                {t('savedSavingBasis', {
                  compared: saving.compared,
                  total: receipt?.worthToday?.matchedLines ?? saving.compared,
                })}
              </Text>
            </View>
          ) : null}
        </View>
      </ScrollView>
      <View className="gap-3 border-t border-line px-5 pt-3">
        <ActionButton label={t('viewReceipt')} onPress={onView} />
        <ActionButton label={t('scanAnother')} variant="secondary" onPress={onScanAnother} />
      </View>
    </View>
  );
};
