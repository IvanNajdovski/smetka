import { Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import type { IDistanceChipsProps } from './distance-chips.types';

const DISTANCES = [1, 3, 5, 10, undefined] as const;

// How far from the shopper the stores may be, saved as it's tapped: on "Your
// location" and on the stores map
export const DistanceChips = ({ value, onChange }: IDistanceChipsProps) => {
  const t = useTranslations('YourLocation');

  return (
    <View className="gap-2 px-5 pb-3">
      <Text className="text-sm font-medium text-foreground">{t('distance')}</Text>
      <View accessibilityRole="radiogroup" className="flex-row gap-2">
        {DISTANCES.map((km) => {
          const isOn = km === value;
          return (
            <Pressable
              key={km ?? 'any'}
              accessibilityRole="radio"
              accessibilityState={{ checked: isOn }}
              onPress={() => onChange(km)}
              className={`min-h-10 flex-1 items-center justify-center rounded-control border px-1 ${isOn ? 'border-teal bg-teal-soft' : 'border-line bg-surface'}`}
            >
              <Text numberOfLines={1} className={`text-sm font-medium ${isOn ? 'text-teal' : 'text-foreground'}`}>
                {km ? t('km', { km }) : t('anyKm')}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
};
