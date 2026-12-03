import { Pressable, Text } from 'react-native';
import { useTranslations } from 'use-intl';

import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';

import type { IListButtonProps } from './list-button.types';

// "Add to list" (apps/web's list-button): a + that turns into a tick, teal
// while the product is on the list; a second tap takes it off
export const ListButton = ({ product, variant = 'icon' }: IListButtonProps) => {
  const { has, toggle } = useShoppingList();
  const t = useTranslations('ListButton');

  const isOnList = has(product.id);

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
      onPress={() => toggle(product)}
      hitSlop={6}
      className={`h-10 w-10 items-center justify-center rounded-control border ${isOnList ? 'border-teal' : 'border-line active:bg-surface'}`}
    >
      <Text className={`text-xl ${isOnList ? 'text-teal' : 'text-foreground'}`}>{isOnList ? '✓' : '+'}</Text>
    </Pressable>
  );
};
