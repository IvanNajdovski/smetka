import { useCameraPermissions } from 'expo-camera';
import { Linking, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { ScreenLoader } from '@/components/indicators/screen-loader/screen-loader.component';

import type { ICameraPermissionGateProps } from './camera-permission-gate.types';

// Renders children only once camera access is granted. If the user said no
// for good (canAskAgain false), the OS won't show the prompt again, so point
// them at Settings instead.
export const CameraPermissionGate = ({ children, explanation }: ICameraPermissionGateProps) => {
  const [permission, requestPermission] = useCameraPermissions();
  const t = useTranslations('Capture');

  if (!permission) {
    return <ScreenLoader />;
  }

  if (permission.granted) {
    return <>{children}</>;
  }

  return (
    <View className="flex-1 items-center justify-center gap-4 px-8">
      <Text className="text-center text-lg font-medium text-foreground">{t('cameraTitle')}</Text>
      <Text className="text-center text-base text-slate">{explanation ?? t('cameraText')}</Text>
      {permission.canAskAgain ? (
        <ActionButton label={t('allowCamera')} onPress={() => void requestPermission()} />
      ) : (
        <ActionButton label={t('openSettings')} onPress={() => void Linking.openSettings()} />
      )}
    </View>
  );
};
