import { router } from 'expo-router';
import { Pressable } from 'react-native';
import { useTranslations } from 'use-intl';

import { AppIcon } from '@/components/icons/app-icon/app-icon.component';
import { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';

// The scanner as an icon, always beside the map's (buttons/map-button)
export const ScanButton = () => {
  const t = useTranslations('Tabs');
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${t('scan')}: ${t('scanHint')}`}
      hitSlop={4}
      onPress={() => router.push('/scan')}
      className="h-10 w-8 items-center justify-center active:opacity-60"
    >
      <AppIcon name={AppIconEnum.Camera} size={24} token="teal" />
    </Pressable>
  );
};
