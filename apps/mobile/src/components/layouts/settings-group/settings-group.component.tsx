import { ActivityIndicator, Pressable, Text, View } from 'react-native';

import type { ISettingsGroupProps } from './settings-group.types';

// Profile's titled block of rows, each opening a screen, with its current value
export const SettingsGroup = ({ title, rows }: ISettingsGroupProps) => {
  return (
    <View className="gap-2">
      <Text accessibilityRole="header" className="text-sm font-medium text-slate">
        {title}
      </Text>
      <View className="overflow-hidden rounded-card border border-line bg-surface">
        {rows.map((row, index) => (
          <Pressable
            key={row.label}
            accessibilityRole="link"
            accessibilityState={{ disabled: !row.onPress, busy: row.isLoading }}
            disabled={!row.onPress}
            onPress={row.onPress}
            className={`flex-row items-center gap-3 px-4 py-4 active:bg-background ${index > 0 ? 'border-t border-line' : ''}`}
          >
            <Text className={`flex-1 text-base ${row.onPress ? 'text-foreground' : 'text-slate'}`}>{row.label}</Text>
            {row.value ? (
              <Text numberOfLines={1} className="max-w-[50%] text-base text-slate">
                {row.value}
              </Text>
            ) : null}
            {row.badge ? (
              <View className="h-6 min-w-6 items-center justify-center rounded-full bg-danger px-1.5">
                <Text maxFontSizeMultiplier={1} className="text-xs font-semibold text-background">
                  {row.badge > 99 ? '99+' : row.badge}
                </Text>
              </View>
            ) : null}
            {row.isLoading ? (
              <ActivityIndicator size={18} className="text-teal" />
            ) : row.onPress ? (
              <Text className="text-base text-slate">›</Text>
            ) : null}
          </Pressable>
        ))}
      </View>
    </View>
  );
};
