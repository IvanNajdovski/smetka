import { Text, View } from 'react-native';

import { formatDenars, formatQty } from '@/utils/helpers/format.helpers';

import type { IReceiptLineCardProps } from './receipt-line-card.types';

export const ReceiptLineCard = ({ line }: IReceiptLineCardProps) => {
  return (
    <View className="flex-row items-start justify-between gap-3 border-b border-ink-2 py-3">
      <View className="flex-1 gap-0.5">
        {/* the matched product's name when there is one, the printed text otherwise */}
        <Text className="text-base text-foreground">{line.productName ?? line.rawString}</Text>
        {line.productName ? <Text className="text-xs text-slate">{line.rawString}</Text> : null}
        <Text className="text-sm text-slate">
          {formatQty(line.qty)} × {formatDenars(line.unitPrice)}
        </Text>
      </View>
      <Text className="text-base font-medium text-foreground">{formatDenars(line.lineTotal)}</Text>
    </View>
  );
};
