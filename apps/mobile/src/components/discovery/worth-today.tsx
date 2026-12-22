import { bestReceiptSaving, receiptChainsToday } from '@smetka/api-client';
import type { IReceiptWorthToday } from '@smetka/shared-types';
import { Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { useLocale } from '@/context/locale/useLocale.hook';
import { formatDenars } from '@/utils/helpers/format.helpers';

export const WorthToday = ({ worth, chainName }: { worth?: IReceiptWorthToday; chainName?: string }) => {
  const t = useTranslations('Today');
  const { locale } = useLocale();
  if (!worth?.cheapestLines) return null;
  const { isAgainstPaid, chains } = receiptChainsToday(worth);
  const saving = bestReceiptSaving(worth);
  return (
    <View className="gap-2 rounded-xl bg-teal-soft p-4">
      <Text className="text-lg font-semibold text-foreground">{t('worth')}</Text>
      {saving && chainName ? (
        <View className="gap-0.5">
          <Text className="font-medium text-foreground">
            {t('saving', { amount: formatDenars(saving.saving, locale), store: saving.name, own: chainName })}
          </Text>
          <Text className="text-xs text-slate">
            {t('savingBasis', { compared: saving.compared, total: worth.matchedLines ?? saving.compared })}
          </Text>
        </View>
      ) : null}
      <Text className="text-sm text-slate">
        {t('paid')} · {formatDenars(worth.paid, locale)}
      </Text>
      <Text className="text-2xl font-semibold text-foreground">{formatDenars(worth.cheapest, locale)}</Text>
      <Text className="text-sm text-slate">{t('estimate', { count: worth.cheapestLines, day: worth.day })}</Text>
      {chains
        .filter((c) => c.found > 0)
        .slice(0, 3)
        .map((c) => (
          <View key={c.chainId} className="flex-row justify-between gap-3">
            <Text className="flex-1 text-foreground">
              {c.name} · {isAgainstPaid ? c.found : c.compared}
            </Text>
            <Text className="font-medium text-foreground">{formatDenars(c.total, locale)}</Text>
          </View>
        ))}
    </View>
  );
};
