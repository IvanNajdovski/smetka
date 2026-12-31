import { useUnstableNativeVariable } from 'nativewind';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useTranslations } from 'use-intl';

import { RING_RADIUS, RING_SIZE, RING_STROKE, RING_STROKE_PICKED } from '@/components/charts/spending-ring/spending-ring.constants';
import { ringPath } from '@/components/charts/spending-ring/spending-ring.helpers';

const { d } = ringPath(RING_SIZE, RING_STROKE_PICKED, RING_RADIUS);

// The spending ring and its rows still loading, about as tall as the real
// ones, so what's under them doesn't jump. One element to a screen reader.
export const SpendingRingSkeleton = () => {
  const t = useTranslations('Common');
  const line = String(useUnstableNativeVariable('--line') ?? '');
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={t('loading')} className="gap-4">
      <View className="items-center justify-center self-center" style={{ width: RING_SIZE, height: RING_SIZE }}>
        <Svg width={RING_SIZE} height={RING_SIZE} style={{ position: 'absolute' }}>
          <Path d={d} fill="none" stroke={line} strokeWidth={RING_STROKE} />
        </Svg>
        <View className="h-8 w-28 rounded-chip bg-line" />
      </View>
      <View className="h-16 items-center justify-center">
        <View className="h-4 w-40 rounded-chip bg-line" />
      </View>
      {[0, 1, 2].map((i) => (
        <View key={i} className="mx-2 h-6 rounded-chip bg-line" />
      ))}
    </View>
  );
};
