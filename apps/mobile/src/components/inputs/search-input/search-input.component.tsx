import { Pressable, Text, TextInput, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { AppIcon } from '@/components/icons/app-icon/app-icon.component';
import { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';

import { SEARCH_MAX_LENGTH } from '@/utils/constants/search.constants';

import type { ISearchInputProps } from './search-input.types';

// apps/web's search-input: a box with a magnifier and the label as its placeholder; the caller debounces
export const SearchInput = ({ label, value, onChange, autoFocus }: ISearchInputProps) => {
  const t = useTranslations('Common');

  return (
    <View className="flex-row items-center gap-2 rounded-control border border-line bg-surface px-3">
      <AppIcon name={AppIconEnum.Search} token="slate" size={20} />
      <TextInput
        accessibilityLabel={label}
        placeholder={label}
        value={value}
        maxLength={SEARCH_MAX_LENGTH}
        onChangeText={onChange}
        autoFocus={autoFocus}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        className="flex-1 py-3 text-base text-foreground placeholder:text-slate"
      />
      {value ? (
        <Pressable accessibilityRole="button" accessibilityLabel={t('clear')} onPress={() => onChange('')} hitSlop={8}>
          <Text className="text-lg text-slate">×</Text>
        </Pressable>
      ) : null}
    </View>
  );
};
