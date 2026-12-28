import { ProductActions } from '@/components/buttons/product-actions/product-actions.component';
import { router } from 'expo-router';
import { useState } from 'react';
import { PanResponder, Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { formatWeight, isWeighed, kgUnit, stepQty } from '@smetka/api-client';

import { ProductPhotoButton } from '@/components/buttons/product-photo-button/product-photo-button.component';
import { WeightModal } from '@/components/modals/weight-modal/weight-modal.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';
import { formatDenars } from '@/utils/helpers/format.helpers';
import { localName } from '@/utils/helpers/locale-name.helpers';

import type { IListLineCardProps } from './list-line-card.types';

// One line of a list or of Shopping (only there, `isTickable`: tick when bought): photo, name (opens the
// product), today's lowest price, − qty +, remove
export const ListLineCard = ({ item, price, isUnpriced, actions, isTickable = false }: IListLineCardProps) => {
  const { locale } = useLocale();
  const list = useShoppingList();
  const { setQty, toggleChecked, remove } = actions ?? list;
  const isTicked = isTickable && item.checked;
  const t = useTranslations('List');

  const [isWeightOpen, setIsWeightOpen] = useState(false);
  // a product sold by weight counts in kilograms and its price is per kg
  const isWeight = isWeighed(item);
  const less = stepQty(item, -1);

  const swipe = PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 22 && Math.abs(g.dx) > 2 * Math.abs(g.dy),
    onPanResponderRelease: (_, g) => {
      if (isTickable && Math.abs(g.dx) > 72 && Math.abs(g.dx) > 2 * Math.abs(g.dy)) toggleChecked(item.id);
    },
  });
  const name = localName(locale, { mk: item.name, en: item.nameEn });

  return (
    <View
      {...swipe.panHandlers}
      className={`flex-row items-center gap-3 border-b border-line py-3 ${isTicked ? 'opacity-50' : ''}`}
    >
      {!isTickable ? null : (
        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel={isTicked ? t('uncheck') : t('check')}
          accessibilityState={{ checked: isTicked }}
          onPress={() => toggleChecked(item.id)}
          hitSlop={8}
          className={`h-8 w-8 items-center justify-center rounded-control border ${isTicked ? 'border-teal bg-teal-soft' : 'border-ink-2'}`}
        >
          {isTicked ? <Text className="text-sm text-teal">✓</Text> : null}
        </Pressable>
      )}
      <ProductPhotoButton imageUrl={item.imageUrl} name={name} productId={item.id} size={52} />
      <View className="flex-1 gap-1">
        <Pressable
          accessibilityRole="link"
          onPress={() => router.push({ pathname: '/products/[id]', params: { id: item.id } })}
          hitSlop={4}
        >
          <Text numberOfLines={2} className={`text-base text-foreground ${isTicked ? 'line-through' : ''}`}>
            {name}
          </Text>
        </Pressable>
        {isUnpriced ? (
          <View className="self-start rounded-chip border border-amber bg-amber-soft px-1.5">
            <Text className="text-xs font-medium text-amber">{t('notToday')}</Text>
          </View>
        ) : price !== undefined ? (
          <Text className="text-sm text-slate">
            {isWeight
              ? [
                  t('cheapestToday', { price: `${formatDenars(price, locale)}/${kgUnit(locale)}` }),
                  ...(item.qty === 1 ? [] : [t('aboutTotal', { price: formatDenars(Math.round(price * item.qty), locale) })]),
                ].join(' · ')
              : t('cheapestToday', { price: formatDenars(price * item.qty, locale) })}
          </Text>
        ) : null}
        <View className="flex-row flex-wrap items-center gap-2">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={less > 0 ? t(isWeight ? 'lessWeight' : 'decrease') : t('remove')}
            onPress={() => setQty(item.id, less)}
            hitSlop={6}
            className="h-8 w-8 items-center justify-center rounded-control border border-line"
          >
            <Text className="text-base text-foreground">−</Text>
          </Pressable>
          {isWeight ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('weightOf', { name, weight: formatWeight(item.qty, locale) })}
              onPress={() => setIsWeightOpen(true)}
              hitSlop={6}
              className="h-8 min-w-14 items-center justify-center rounded-control bg-teal-soft px-2"
            >
              <Text className="text-base font-medium text-teal">{formatWeight(item.qty, locale)}</Text>
            </Pressable>
          ) : (
            <Text className="min-w-6 text-center text-base text-foreground">{item.qty}</Text>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t(isWeight ? 'moreWeight' : 'increase')}
            onPress={() => setQty(item.id, stepQty(item, 1))}
            hitSlop={6}
            className="h-8 w-8 items-center justify-center rounded-control border border-line"
          >
            <Text className="text-base text-foreground">+</Text>
          </Pressable>
          <ProductActions details={item} goldProductId={item.id} name={name} />
          <Pressable accessibilityRole="button" onPress={() => remove(item.id)} hitSlop={6}>
            <Text className="text-sm text-slate">{t('remove')}</Text>
          </Pressable>
        </View>
      </View>
      {isWeightOpen ? (
        <WeightModal
          qty={item.qty}
          name={name}
          onChange={(qty) => setQty(item.id, qty)}
          onClose={() => setIsWeightOpen(false)}
        />
      ) : null}
    </View>
  );
};
