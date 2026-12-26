import { ActivityIndicator, Pressable, Text } from 'react-native';
import { useTranslations } from 'use-intl';

import { AppIcon } from '@/components/icons/app-icon/app-icon.component';
import { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';

import type { IMapButtonProps } from './map-button.types';

// The way to the map of the stores nearby: in Home's search box and Search's
// header, so it takes no row of its own. Named, since an icon alone was missed
export const MapButton = ({ isLoading, onPress }: IMapButtonProps) => {
  const t = useTranslations();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${t('Dashboard.map')}: ${t('Browse.mapText')}`}
      accessibilityState={{ busy: isLoading }}
      hitSlop={8}
      onPress={onPress}
      className="flex-row items-center gap-1 active:opacity-60"
    >
      {isLoading ? (
        <ActivityIndicator size={20} className="text-teal" />
      ) : (
        <AppIcon name={AppIconEnum.Map} size={20} token="teal" />
      )}
      <Text className="font-medium text-teal">{t('Dashboard.map')}</Text>
    </Pressable>
  );
};
