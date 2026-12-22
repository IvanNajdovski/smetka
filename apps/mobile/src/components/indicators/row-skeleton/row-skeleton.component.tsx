import { View } from 'react-native';
import { useTranslations } from 'use-intl';

import type { IRowSkeletonProps } from './row-skeleton.types';

// Rows still loading, in the shape of a product or brand row: a list whose
// filter changed shows these, never the last filter's rows. One element to
// a screen reader.
export const RowSkeleton = ({ photoSize, count = 6 }: IRowSkeletonProps) => {
  const t = useTranslations('Common');

  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={t('loading')}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} className="flex-row items-center gap-3 border-b border-line py-3.5">
          <View className="rounded-control bg-line" style={{ width: photoSize, height: photoSize }} />
          <View className="flex-1 gap-2">
            <View className="h-4 w-4/5 rounded-chip bg-line" />
            <View className="h-3 w-2/5 rounded-chip bg-line" />
          </View>
        </View>
      ))}
    </View>
  );
};
