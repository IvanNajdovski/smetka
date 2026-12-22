import { ProductActions } from '@/components/buttons/product-actions/product-actions.component';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useMatchReceiptLineMutation, useReceiptLineSuggestionsQuery } from '@/api/queries/receipts/receipts.queries';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { formatDenars } from '@/utils/helpers/format.helpers';

import type { IReceiptLineSuggestionsProps } from './receipt-line-suggestions.types';

export const ReceiptLineSuggestions = ({ receiptId, lineId, currentProductId, onMatched }: IReceiptLineSuggestionsProps) => {
  const { locale } = useLocale();
  const t = useTranslations('Receipts');
  const suggestionsQuery = useReceiptLineSuggestionsQuery(receiptId, lineId, true);
  const matchMutation = useMatchReceiptLineMutation(receiptId);

  if (suggestionsQuery.isLoading) {
    return <ActivityIndicator className="py-3" />;
  }
  if (suggestionsQuery.isError) {
    return <FormBanner tone="error">{t('suggestionsError')}</FormBanner>;
  }

  // changing a match: the product it has now isn't a choice
  const suggestions = (suggestionsQuery.data ?? []).filter(
    (s) => !currentProductId || s.goldProductId !== currentProductId,
  );
  if (suggestions.length === 0) {
    return <Text className="py-2 text-sm text-slate">{t('suggestionsEmpty')}</Text>;
  }

  return (
    <View className="gap-2 py-2">
      {matchMutation.isError ? <FormBanner tone="error">{t('suggestionsSaveError')}</FormBanner> : null}
      {suggestions.map((suggestion) => (
        <View key={suggestion.silverProductId} className="flex-row items-center gap-2">
          <Pressable
            disabled={matchMutation.isPending}
            onPress={() =>
              matchMutation.mutate({ lineId, silverProductId: suggestion.silverProductId }, { onSuccess: onMatched })
            }
            className="flex-1 flex-row items-center justify-between gap-3 rounded-lg border border-ink-2 bg-surface px-3 py-2 active:opacity-70"
          >
            <View className="flex-1 gap-0.5">
              <Text className="text-sm text-foreground" numberOfLines={2}>
                {suggestion.productName ?? suggestion.rawString}
              </Text>
              {suggestion.productName ? (
                <Text className="text-xs text-slate" numberOfLines={1}>
                  {suggestion.rawString}
                </Text>
              ) : null}
            </View>
            <View className="items-end gap-0.5">
              {suggestion.latestPrice !== undefined ? (
                <Text className="text-sm text-foreground">{formatDenars(suggestion.latestPrice, locale)}</Text>
              ) : null}
              {suggestion.priceMatches ? <Text className="text-xs text-teal">{t('samePrice')}</Text> : null}
            </View>
          </Pressable>
          {suggestion.goldProductId && (
            <ProductActions
              details={{
                name: suggestion.productName,
                nameEn: suggestion.productNameEn,
                imageUrl: suggestion.productImageUrl,
              }}
              goldProductId={suggestion.goldProductId}
              name={suggestion.productName ?? suggestion.rawString}
            />
          )}
        </View>
      ))}
    </View>
  );
};
