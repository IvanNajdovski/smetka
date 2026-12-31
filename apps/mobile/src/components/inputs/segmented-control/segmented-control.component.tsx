import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import type { ISegmentedControlProps } from './segmented-control.types';

const SLIDE = { duration: 200, easing: Easing.out(Easing.cubic) };

// One choice out of a few (language, theme): bordered segments, the picked
// one filled with the foreground color, which flips with the theme (the
// fixed ink CTA pair nearly vanishes on the dark background). The fill
// slides to the new choice, at once under "reduce motion".
export const SegmentedControl = <TValue extends string>({
  label,
  options,
  value,
  onChange,
}: ISegmentedControlProps<TValue>) => {
  // inside the border; until it's measured the picked segment fills itself
  const [width, setWidth] = useState(0);
  const index = options.findIndex((option) => option.value === value);
  const at = useSharedValue(index);

  useEffect(() => {
    at.value = withTiming(index, SLIDE);
  }, [at, index]);

  const segment = width / options.length;
  const fillStyle = useAnimatedStyle(() => ({ transform: [{ translateX: at.value * segment }] }), [segment]);

  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} className="flex-row rounded-control border border-line">
      <View
        pointerEvents="none"
        className="absolute inset-0"
        onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
      >
        {width > 0 && index >= 0 ? (
          <Animated.View style={[{ width: segment, height: '100%' }, fillStyle]}>
            <View className="flex-1 rounded-control bg-foreground" />
          </Animated.View>
        ) : null}
      </View>
      {options.map((option) => {
        const isSelected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ selected: isSelected }}
            onPress={() => onChange(option.value)}
            className={`flex-1 items-center rounded-control px-2 py-2.5 ${isSelected ? (width > 0 ? '' : 'bg-foreground') : 'active:opacity-60'}`}
          >
            <Text className={`text-sm font-medium ${isSelected ? 'text-background' : 'text-foreground'}`}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
};
