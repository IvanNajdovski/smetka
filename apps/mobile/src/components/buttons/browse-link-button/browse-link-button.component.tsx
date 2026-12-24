import { Pressable, Text, View } from 'react-native';

import type { IBrowseLinkButtonProps } from './browse-link-button.types';

// A row that opens a browse screen (Search tab: Promotions, Brands, Chains, Map)
export const BrowseLinkButton = ({ title, text, onPress }: IBrowseLinkButtonProps) => {
  return (
    <Pressable
      accessibilityRole="link"
      onPress={onPress}
      className="flex-row items-center gap-3 border-b border-line py-4 active:bg-surface"
    >
      <View className="flex-1 gap-0.5">
        <Text className="text-base font-medium text-foreground">{title}</Text>
        <Text className="text-sm text-slate">{text}</Text>
      </View>
      <Text className="text-xl text-slate">›</Text>
    </Pressable>
  );
};
