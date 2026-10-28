import { ActivityIndicator, Pressable, Text, View } from 'react-native';

import { useMatchReceiptLineMutation, useReceiptLineSuggestionsQuery } from '@/api/queries/receipts/receipts.queries';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { formatDenars } from '@/utils/helpers/format.helpers';

import {
  SUGGESTIONS_EMPTY,
  SUGGESTIONS_ERROR,
  SUGGESTIONS_PRICE_MATCH,
  SUGGESTIONS_SAVE_ERROR,
} from './receipt-line-suggestions.constants';
import type { IReceiptLineSuggestionsProps } from './receipt-line-suggestions.types';

export const ReceiptLineSuggestions = ({ receiptId, lineId, onMatched }: IReceiptLineSuggestionsProps) => {
  const suggestionsQuery = useReceiptLineSuggestionsQuery(receiptId, lineId, true);
  const matchMutation = useMatchReceiptLineMutation(receiptId);

  if (suggestionsQuery.isLoading) {
    return <ActivityIndicator className="py-3" />;
  }
  if (suggestionsQuery.isError) {
    return <FormBanner tone="error">{SUGGESTIONS_ERROR}</FormBanner>;
  }

  const suggestions = suggestionsQuery.data ?? [];
  if (suggestions.length === 0) {
    return <Text className="py-2 text-sm text-slate">{SUGGESTIONS_EMPTY}</Text>;
  }

  return (
    <View className="gap-2 py-2">
      {matchMutation.isError ? <FormBanner tone="error">{SUGGESTIONS_SAVE_ERROR}</FormBanner> : null}
      {suggestions.map((suggestion) => (
        <Pressable
          key={suggestion.silverProductId}
          disabled={matchMutation.isPending}
          onPress={() =>
            matchMutation.mutate(
              { lineId, silverProductId: suggestion.silverProductId },
              { onSuccess: onMatched },
            )
          }
          className="flex-row items-center justify-between gap-3 rounded-lg border border-ink-2 bg-surface px-3 py-2 active:opacity-70"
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
              <Text className="text-sm text-foreground">{formatDenars(suggestion.latestPrice)}</Text>
            ) : null}
            {suggestion.priceMatches ? <Text className="text-xs text-teal">{SUGGESTIONS_PRICE_MATCH}</Text> : null}
          </View>
        </Pressable>
      ))}
    </View>
  );
};
