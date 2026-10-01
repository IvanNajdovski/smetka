import { useCameraPermissions } from 'expo-camera';
import { Linking, Text, View } from 'react-native';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { ScreenLoader } from '@/components/indicators/screen-loader/screen-loader.component';

import type { ICameraPermissionGateProps } from './camera-permission-gate.types';

// Renders children only once camera access is granted. If the user said no
// for good (canAskAgain false), the OS won't show the prompt again, so point
// them at Settings instead.
export const CameraPermissionGate = ({ children }: ICameraPermissionGateProps) => {
  const [permission, requestPermission] = useCameraPermissions();

  if (!permission) {
    return <ScreenLoader />;
  }

  if (permission.granted) {
    return <>{children}</>;
  }

  return (
    <View className="flex-1 items-center justify-center gap-4 px-8">
      <Text className="text-center text-lg font-medium text-foreground">Camera access needed</Text>
      <Text className="text-center text-base text-slate">
        Сметка reads the QR code and the printed items from your receipt. Photos stay on your phone — only the
        recognised text is sent.
      </Text>
      {permission.canAskAgain ? (
        <ActionButton label="Allow camera" onPress={() => void requestPermission()} />
      ) : (
        <ActionButton label="Open Settings" onPress={() => void Linking.openSettings()} />
      )}
    </View>
  );
};
