import { ActivityIndicator, Pressable } from 'react-native';
import { useTranslations } from 'use-intl';

import { AppIcon } from '@/components/icons/app-icon/app-icon.component';
import { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';

import type { IMapButtonProps } from './map-button.types';

// The way to the map of the stores nearby: an icon in Home's search box and,
// beside Scan, in every other page's header (layouts/header-actions)
export const MapButton = ({ isLoading, onPress }: IMapButtonProps) => {
  const t = useTranslations();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${t('Dashboard.map')}: ${t('Browse.mapText')}`}
      accessibilityState={{ busy: isLoading }}
      hitSlop={4}
      onPress={onPress}
      className="h-10 w-8 items-center justify-center active:opacity-60"
    >
      {isLoading ? (
        <ActivityIndicator size={24} className="text-teal" />
      ) : (
        <AppIcon name={AppIconEnum.Map} size={24} token="teal" />
      )}
    </Pressable>
  );
};
