import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { ReceiptLineSuggestions } from '@/components/lists/receipt-line-suggestions/receipt-line-suggestions.component';
import { formatDenars, formatQty } from '@/utils/helpers/format.helpers';

import { RECEIPT_LINE_CHOOSE, RECEIPT_LINE_CLOSE } from './receipt-line-card.constants';
import type { IReceiptLineCardProps } from './receipt-line-card.types';

export const ReceiptLineCard = ({ line, receiptId, canMatch }: IReceiptLineCardProps) => {
  const [isPicking, setIsPicking] = useState(false);
  // a register cuts long names short; the user can pick which listing it was
  const canPick = canMatch && !line.goldProductId;

  return (
    <View className="border-b border-ink-2 py-3">
      <View className="flex-row items-start justify-between gap-3">
        <View className="flex-1 gap-0.5">
          {/* the matched product's name when there is one, the printed text otherwise */}
          <Text className="text-base text-foreground">{line.productName ?? line.rawString}</Text>
          {line.productName ? <Text className="text-xs text-slate">{line.rawString}</Text> : null}
          <Text className="text-sm text-slate">
            {formatQty(line.qty)} × {formatDenars(line.unitPrice)}
          </Text>
          {canPick ? (
            <Pressable onPress={() => setIsPicking((open) => !open)} hitSlop={8}>
              <Text className="text-sm font-medium text-teal">{isPicking ? RECEIPT_LINE_CLOSE : RECEIPT_LINE_CHOOSE}</Text>
            </Pressable>
          ) : null}
        </View>
        <Text className="text-base font-medium text-foreground">{formatDenars(line.lineTotal)}</Text>
      </View>
      {canPick && isPicking ? (
        <ReceiptLineSuggestions receiptId={receiptId} lineId={line.id} onMatched={() => setIsPicking(false)} />
      ) : null}
    </View>
  );
};
