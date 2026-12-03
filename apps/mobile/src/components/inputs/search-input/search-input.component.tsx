import { Pressable, Text, TextInput, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { AppIcon } from '@/components/icons/app-icon/app-icon.component';
import { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';

import type { ISearchInputProps } from './search-input.types';

// apps/web's search-input: a box with a magnifier; the caller debounces
export const SearchInput = ({ label, value, onChange, autoFocus }: ISearchInputProps) => {
  const t = useTranslations('Common');

  return (
    <View className="gap-1.5">
      <Text className="text-sm font-medium text-foreground">{label}</Text>
      <View className="flex-row items-center gap-2 rounded-control border border-ink-2 bg-surface px-3">
        <AppIcon name={AppIconEnum.Search} token="slate" size={20} />
        <TextInput
          accessibilityLabel={label}
          value={value}
          onChangeText={onChange}
          autoFocus={autoFocus}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
          className="flex-1 py-3 text-base text-foreground"
        />
        {value ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t('clear')} onPress={() => onChange('')} hitSlop={8}>
            <Text className="text-lg text-slate">×</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
};
