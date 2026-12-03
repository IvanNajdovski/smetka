import { ReceiptParseStatusEnum } from '@smetka/shared-types';
import { Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { ParseStatusBadge } from '@/components/indicators/parse-status-badge/parse-status-badge.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { formatDate, formatDenars } from '@/utils/helpers/format.helpers';

import type { IReceiptCardProps } from './receipt-card.types';

export const ReceiptCard = ({ receipt, onPress }: IReceiptCardProps) => {
  const { locale } = useLocale();
  const t = useTranslations('Receipts');

  const storeLabel = receipt.storeName
    ? [receipt.chainName, receipt.storeName].filter(Boolean).join(' · ')
    : t('unknownStore');
  const isOk = receipt.parseStatus === ReceiptParseStatusEnum.Ok;

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      className="gap-2 rounded-xl border border-ink-2 px-4 py-3.5 active:opacity-70"
    >
      <View className="flex-row items-start justify-between gap-3">
        <View className="flex-1 gap-0.5">
          <Text className="text-base font-medium text-foreground" numberOfLines={1}>
            {storeLabel}
          </Text>
          <Text className="text-sm text-slate">
            {formatDate(receipt.purchasedAt)} · {t('items', { count: receipt.lineCount })}
          </Text>
        </View>
        {/* a non-ok total is what the receipt printed, not checked spending — show it muted */}
        <Text className={`text-base font-semibold ${isOk ? 'text-foreground' : 'text-slate'}`}>
          {formatDenars(receipt.total, locale)}
        </Text>
      </View>
      <ParseStatusBadge status={receipt.parseStatus} />
    </Pressable>
  );
};
