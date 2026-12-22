import { View } from 'react-native';
import { useTranslations } from 'use-intl';

import { DEAL_TILE_NAME_HEIGHT, DEAL_TILE_WIDTH } from '@/components/cards/deal-tile-card/deal-tile-card.constants';

// A row of promotions still loading, title and all, about as tall as the real
// one, so what's under it doesn't jump. One element to a screen reader.
export const TileSkeleton = () => {
  const t = useTranslations('Common');
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={t('loading')} className="gap-6">
      <View className="h-7 w-1/2 rounded-chip bg-line" />
      <View className="flex-row gap-3 overflow-hidden">
        {[0, 1, 2].map((i) => (
          <View
            key={i}
            style={{ width: DEAL_TILE_WIDTH }}
            className="shrink-0 overflow-hidden rounded-[16px] border border-line bg-surface"
          >
            <View style={{ height: DEAL_TILE_WIDTH - 22 }} className="bg-line" />
            <View className="gap-2 p-3">
              <View style={{ height: DEAL_TILE_NAME_HEIGHT }} className="mt-4 rounded-chip bg-line" />
              <View className="mb-1 mt-3 h-10 w-1/2 rounded-chip bg-line" />
            </View>
          </View>
        ))}
      </View>
    </View>
  );
};
