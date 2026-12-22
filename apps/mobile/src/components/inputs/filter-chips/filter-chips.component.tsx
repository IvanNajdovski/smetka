import { Pressable, ScrollView, Text } from 'react-native';

import type { IFilterChipsProps } from './filter-chips.types';

// A row of chips that scrolls sideways, one picked (apps/web's filter-chip
// row), the picked one in soft teal
export const FilterChips = ({ label, options, value, onChange, isSmall = false }: IFilterChipsProps) => {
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
            className={`rounded-chip border ${isSmall ? 'px-2.5 py-1' : 'px-3 py-1.5'} ${isSelected ? 'border-teal bg-teal-soft' : 'border-line bg-surface active:opacity-70'}`}
          >
            <Text className={`${isSmall ? 'text-xs' : 'text-sm'} ${isSelected ? 'font-medium text-teal' : 'text-ink-2'}`}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
};
