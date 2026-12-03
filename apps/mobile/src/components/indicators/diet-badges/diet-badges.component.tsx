import { Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { DIET_BADGE_CLASSES } from './diet-badges.constants';
import { dietBadges } from './diet-badges.helpers';
import type { IDietBadgesProps } from './diet-badges.types';

export const DietBadges = ({ dietary }: IDietBadgesProps) => {
  const t = useTranslations('Diet');

  const badges = dietBadges(dietary);

  if (badges.length === 0) return null;

  return (
    <View className="flex-row flex-wrap gap-2">
      {badges.map((badge) => (
        <View key={badge.key} className={`rounded-chip border px-2.5 py-1 ${DIET_BADGE_CLASSES[badge.tone].container}`}>
          <Text className={`text-xs font-medium ${DIET_BADGE_CLASSES[badge.tone].text}`}>
            {t(`${badge.key}.label`, badge.values)}
          </Text>
        </View>
      ))}
    </View>
  );
};
