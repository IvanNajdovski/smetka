import { Text, View } from 'react-native';

import { formatDenars, formatQty } from '@/utils/helpers/format.helpers';

import type { ITopProductCardProps } from './top-product-card.types';

export const TopProductCard = ({ product, rank }: ITopProductCardProps) => {
  return (
    <View className="flex-row items-center gap-3 border-b border-ink-2 py-3">
      <Text className="w-6 text-sm text-slate">{rank}.</Text>
      <View className="flex-1 gap-0.5">
        <Text className="text-base text-foreground" numberOfLines={2}>
          {product.name}
        </Text>
        <Text className="text-xs text-slate">
          {formatQty(product.qty)} bought · {product.lineCount} {product.lineCount === 1 ? 'time' : 'times'}
        </Text>
      </View>
      <Text className="text-base font-medium text-foreground">{formatDenars(product.total)}</Text>
    </View>
  );
};
