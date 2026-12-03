import { Pressable, ScrollView, Text } from 'react-native';

import type { IFilterChipsProps } from './filter-chips.types';

// A row of chips that scrolls sideways, one picked (apps/web's filter-chip
// row); the picked chip uses bg-foreground/text-background, which flip
export const FilterChips = ({ label, options, value, onChange }: IFilterChipsProps) => {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityLabel={label}
      contentContainerClassName="gap-2 px-5"
    >
      {options.map((option) => {
        const isSelected = option.value === value;
        return (
          <Pressable
            key={option.value ?? 'all'}
            accessibilityRole="button"
            accessibilityState={{ selected: isSelected }}
            onPress={() => onChange(option.value)}
            className={`rounded-chip border px-3 py-1.5 ${isSelected ? 'border-foreground bg-foreground' : 'border-line active:bg-surface'}`}
          >
            <Text className={`text-sm ${isSelected ? 'text-background' : 'text-foreground'}`}>{option.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
};
