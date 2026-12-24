import { Pressable, Text, View } from 'react-native';

import { AppIcon } from '@/components/icons/app-icon/app-icon.component';
import { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';

import type { IOptionListProps } from './option-list.types';

// One of a few, a row each with a tick on the picked one (Settings > Language, Theme)
export const OptionList = <T extends string>({ options, value, onChange }: IOptionListProps<T>) => {
  return (
    <View accessibilityRole="radiogroup" className="overflow-hidden rounded-card border border-line bg-surface">
      {options.map((option, index) => {
        const isPicked = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: isPicked }}
            onPress={() => onChange(option.value)}
            className={`min-h-14 flex-row items-center gap-3 px-4 py-3 active:bg-background ${index > 0 ? 'border-t border-line' : ''}`}
          >
            <Text className={`flex-1 text-base ${isPicked ? 'font-semibold text-teal' : 'text-foreground'}`}>
              {option.label}
            </Text>
            {isPicked ? <AppIcon name={AppIconEnum.Check} token="teal" size={20} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
};
