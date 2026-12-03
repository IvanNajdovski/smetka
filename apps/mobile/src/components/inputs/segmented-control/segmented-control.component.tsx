import { Pressable, Text, View } from 'react-native';

import type { ISegmentedControlProps } from './segmented-control.types';

// One choice out of a few (language, theme): bordered segments, the picked
// one filled with the foreground color, which flips with the theme (the
// fixed ink CTA pair nearly vanishes on the dark background)
export const SegmentedControl = <TValue extends string>({
  label,
  options,
  value,
  onChange,
}: ISegmentedControlProps<TValue>) => {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} className="flex-row rounded-control border border-line">
      {options.map((option) => {
        const isSelected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ selected: isSelected }}
            onPress={() => onChange(option.value)}
            className={`flex-1 items-center rounded-control px-2 py-2.5 ${isSelected ? 'bg-foreground' : 'active:bg-surface'}`}
          >
            <Text className={`text-sm font-medium ${isSelected ? 'text-background' : 'text-foreground'}`}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
};
