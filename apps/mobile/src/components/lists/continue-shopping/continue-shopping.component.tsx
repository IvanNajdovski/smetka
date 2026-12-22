import { router } from 'expo-router';
import { Pressable, Text } from 'react-native';
import { useTranslations } from 'use-intl';

import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';

// An unfinished trip, back in one tap (docs/shopping-flow.md, section 1):
// "Continue shopping · 7 of 17" on the home screen. Signed-in users with an
// active (not archived) trip only; the first in the lists' order. Opens it in the List tab.
export const ContinueShopping = () => {
  const t = useTranslations('List');
  const { lists, isSaved, switchList } = useShoppingList();
  if (!isSaved) return null;
  const trip = lists.find((l) => l.tripSources && !l.archived && l.items.length > 0);
  if (!trip) return null;
  const done = trip.items.filter((i) => i.checked).length;
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => {
        switchList(trip.id);
        router.navigate('/list');
      }}
      className="gap-0.5 rounded-card bg-teal px-4 py-3"
    >
      <Text className="text-base font-semibold text-paper">
        {t('continueShopping', { done, total: trip.items.length })}
      </Text>
      <Text numberOfLines={1} className="text-xs text-paper">
        {trip.name}
      </Text>
    </Pressable>
  );
};
