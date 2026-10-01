import { CameraView } from 'expo-camera';
import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { CameraPermissionGate } from '@/components/layouts/camera-permission-gate/camera-permission-gate.component';

import { PHOTO_STEP_CAPTURE_FAILED_MESSAGE } from './photo-step.constants';
import type { IPhotoStepProps } from './photo-step.types';

export const PhotoStep = ({ error, onPhotoTaken }: IPhotoStepProps) => {
  const cameraRef = useRef<CameraView>(null);

  const [isCameraReady, setIsCameraReady] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const [captureError, setCaptureError] = useState<string>();

  const message = captureError ?? error;

  const handleCapture = async () => {
    if (!cameraRef.current) return;
    setIsCapturing(true);
    setCaptureError(undefined);
    try {
      // full quality: small receipt print is the hardest part for OCR.
      // The photo is only read on-device and never uploaded.
      const photo = await cameraRef.current.takePictureAsync({ quality: 1 });
      onPhotoTaken(photo.uri);
    } catch {
      setCaptureError(PHOTO_STEP_CAPTURE_FAILED_MESSAGE);
    } finally {
      setIsCapturing(false);
    }
  };

  return (
    <View className="flex-1 gap-4 px-5 pb-4">
      <View className="gap-1">
        <Text className="text-xl font-semibold text-foreground">2. Photograph the items</Text>
        <Text className="text-base text-slate">
          Fit everything from the first item down to ВКУПЕН ПРОМЕТ and the date. Flat, in good light, no shadows.
        </Text>
      </View>
      {message ? <FormBanner tone="warning">{message}</FormBanner> : null}
      <View className="flex-1 overflow-hidden rounded-2xl border border-ink-2">
        <CameraPermissionGate>
          <CameraView
            ref={cameraRef}
            style={StyleSheet.absoluteFill}
            facing="back"
            onCameraReady={() => setIsCameraReady(true)}
          />
        </CameraPermissionGate>
      </View>
      <ActionButton
        label="Take photo"
        loadingLabel="Taking photo…"
        loading={isCapturing}
        disabled={!isCameraReady}
        onPress={() => void handleCapture()}
      />
    </View>
  );
};
