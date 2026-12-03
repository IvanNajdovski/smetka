import { Text, View } from 'react-native';

import type { IMatchingProgressProps } from './matching-progress.types';

// A draft receipt's lines being matched one by one (apps/web's scan modal):
// "3 / 10", a bar and the printed line it is on
export const MatchingProgress = ({ label, done, total, current }: IMatchingProgressProps) => {
  const share = Math.round((done / Math.max(total, 1)) * 100);

  return (
    <View className="flex-1 justify-center gap-3 px-5" accessibilityRole="progressbar" accessibilityLiveRegion="polite">
      <View className="flex-row items-baseline justify-between gap-3">
        <Text className="text-base text-slate">{label}</Text>
        <Text className="text-base font-medium text-foreground">
          {Math.min(done + 1, total)} / {total}
        </Text>
      </View>
      <View className="h-1.5 w-full overflow-hidden rounded-full bg-line">
        <View className="h-full bg-teal" style={{ width: `${share}%` }} />
      </View>
      {current ? (
        <Text numberOfLines={1} className="font-mono text-sm text-foreground">
          {current}
        </Text>
      ) : null}
    </View>
  );
};
