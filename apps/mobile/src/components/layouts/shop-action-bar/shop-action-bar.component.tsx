import { Text, View } from 'react-native';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';

import type { IShopActionBarProps } from './shop-action-bar.types';

// Shopping's one main action per step, always in reach: a bar under the
// screen's scrolling content with where the step stands and its button
// (Start shopping, Finish). apps/web's layouts/shop-action-bar.
export const ShopActionBar = ({ summary, detail, actionLabel, onAction, isDisabled, isLoading }: IShopActionBarProps) => (
  <View className="flex-row items-center gap-3 border-t border-line bg-background px-5 py-3">
    <View className="flex-1">
      <Text numberOfLines={1} className="text-sm font-semibold text-foreground">
        {summary}
      </Text>
      {detail ? (
        <Text numberOfLines={2} className="text-xs text-slate">
          {detail}
        </Text>
      ) : null}
    </View>
    <View className="min-w-36">
      <ActionButton label={actionLabel} onPress={onAction} disabled={isDisabled} loading={isLoading} />
    </View>
  </View>
);
