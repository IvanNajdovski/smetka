import { router } from 'expo-router';
import { Pressable, Text } from 'react-native';
import { useTranslations } from 'use-intl';

import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';

// The trip under way, back in one tap (docs/shopping-flow.md, section 1):
// "Continue shopping · 7 of 17" on Home and the List tab. Signed in with an
// unfinished trip only (the context's `trip`); opens Shopping.
export const ContinueShopping = () => {
  const t = useTranslations('List');
  const { trip } = useShoppingList();
  if (!trip || trip.items.length === 0) return null;
  const done = trip.items.filter((i) => i.checked).length;
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.push('/shop')}
      className="gap-0.5 rounded-card bg-teal px-4 py-3"
    >
      <Text className="text-base font-semibold text-paper">
        {t('continueShopping', { done, total: trip.items.length })}
      </Text>
      <Text numberOfLines={1} className="text-xs text-paper">
        {(trip.tripSources ?? []).map((s) => s.name).join(' + ')}
      </Text>
    </Pressable>
  );
};
