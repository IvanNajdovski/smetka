import { Animated, Pressable, Text, useAnimatedValue } from 'react-native';
import { useTranslations } from 'use-intl';

import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';

import type { IListButtonProps } from './list-button.types';

// "Add to list" (apps/web's list-button): a + that turns into a tick, teal
// while the product is on the list; a second tap takes it off
export const ListButton = ({ product, variant = 'icon' }: IListButtonProps) => {
  const { has, toggle } = useShoppingList();
  const t = useTranslations('ListButton');

  const isOnList = has(product.id);
  const scale = useAnimatedValue(1);
  const toggleItem = () => {
    toggle(product);
    scale.setValue(0.76);
    Animated.spring(scale, { toValue: 1, speed: 26, bounciness: 5, useNativeDriver: true }).start();
  };

  if (variant === 'full') {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: isOnList }}
        onPress={() => toggle(product)}
        className={`items-center rounded-control px-6 py-3.5 ${isOnList ? 'border border-teal' : 'bg-ink active:bg-ink-hover'}`}
      >
        <Text className={`text-base font-medium ${isOnList ? 'text-teal' : 'text-paper'}`}>
          {isOnList ? `✓ ${t('added')}` : `+ ${t('add')}`}
        </Text>
      </Pressable>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={isOnList ? t('remove') : t('add')}
      accessibilityState={{ selected: isOnList }}
      onPress={toggleItem}
      hitSlop={6}
      className={`h-10 w-10 items-center justify-center rounded-full border ${isOnList ? 'border-teal bg-teal-soft' : 'border-line active:bg-surface'}`}
    >
      <Animated.View style={{ transform: [{ scale }] }}>
        <Text className={`text-xl ${isOnList ? 'text-teal' : 'text-foreground'}`}>{isOnList ? '✓' : '+'}</Text>
      </Animated.View>
    </Pressable>
  );
};
