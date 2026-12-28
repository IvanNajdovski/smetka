import { ActivityIndicator, Pressable, Text } from 'react-native';
import { useTranslations } from 'use-intl';

import type { IMapButtonProps } from './map-button.types';

// "See on the map →" with the markets: a text link, as "View all →" in a
// section's header (layouts/section-header)
export const MapButton = ({ isLoading, chainName, onPress }: IMapButtonProps) => {
  const t = useTranslations('Dashboard');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={chainName ? `${t('onMap')}: ${chainName}` : t('onMap')}
      accessibilityState={{ busy: isLoading }}
      hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
      onPress={onPress}
      className="flex-row items-center gap-2 self-start active:opacity-60"
    >
      <Text className="text-sm font-medium text-teal">{t('onMap')} →</Text>
      {isLoading ? <ActivityIndicator size={16} className="text-teal" /> : null}
    </Pressable>
  );
};
