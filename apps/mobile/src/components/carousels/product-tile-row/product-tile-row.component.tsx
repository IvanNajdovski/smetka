import { Text, View } from 'react-native';

import { DealTileCard } from '@/components/cards/deal-tile-card/deal-tile-card.component';
import { ScrollRow } from '@/components/carousels/scroll-row/scroll-row.component';

import type { IProductTileRowProps } from './product-tile-row.types';

// A titled row of product tiles, moved by swipe or its arrows; nothing without products
export const ProductTileRow = ({ title, products }: IProductTileRowProps) => {
  if (products.length === 0) return null;

  return (
    <View className="gap-3">
      <Text accessibilityRole="header" className="text-lg font-semibold text-foreground">
        {title}
      </Text>
      <ScrollRow label={title} hasFloatingButtons>
        {products.map((product) => (
          <DealTileCard key={product.goldProductId} deal={product} />
        ))}
      </ScrollRow>
    </View>
  );
};
