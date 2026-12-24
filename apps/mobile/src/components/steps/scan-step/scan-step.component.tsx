import { CameraView } from 'expo-camera';
import type { BarcodeScanningResult } from 'expo-camera';
import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { CameraPermissionGate } from '@/components/layouts/camera-permission-gate/camera-permission-gate.component';
import { isFiscalReceiptQr } from '@/utils/helpers/qr-payload.helpers';

import type { IScanStepProps } from './scan-step.types';

// One camera for the whole scan: it finds the receipt's code by itself, then
// the same view takes the photo of the items
export const ScanStep = ({ hasCode, error, onCodeScanned, onPhotoTaken }: IScanStepProps) => {
  const t = useTranslations('Capture');

  const cameraRef = useRef<CameraView>(null);

  const [isCameraReady, setIsCameraReady] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const [hasCaptureFailed, setHasCaptureFailed] = useState(false);
  const [isOtherCode, setIsOtherCode] = useState(false);

  const message = error
    ? t(`errors.${error}`)
    : hasCode
      ? hasCaptureFailed
        ? t('photoFailed')
        : undefined
      : isOtherCode
        ? t('notAReceipt')
        : undefined;

  // fires repeatedly while a code is in view; the capture reducer ignores
  // everything after the first accepted scan
  const handleBarcodeScanned = ({ data }: BarcodeScanningResult) => {
    if (isFiscalReceiptQr(data)) onCodeScanned(data);
    else setIsOtherCode(true);
  };

  const handleCapture = async () => {
    if (!cameraRef.current) return;
    setIsCapturing(true);
    setHasCaptureFailed(false);
    try {
      // full quality: small receipt print is the hardest part for OCR.
      // The photo is only read on-device and never uploaded.
      const photo = await cameraRef.current.takePictureAsync({ quality: 1 });
      onPhotoTaken(photo.uri);
    } catch {
      setHasCaptureFailed(true);
    } finally {
      setIsCapturing(false);
    }
  };

  return (
    <View className="flex-1 gap-4 px-5 pb-4">
      <View accessibilityLiveRegion="polite" className="gap-1">
        <Text className="text-xl font-semibold text-foreground">{hasCode ? t('photoTitle') : t('qrTitle')}</Text>
        <Text className="text-base text-slate">{hasCode ? t('photoText') : t('qrText')}</Text>
      </View>
      {message ? <FormBanner tone="warning">{message}</FormBanner> : null}
      <View className={`flex-1 overflow-hidden rounded-2xl border-2 ${hasCode ? 'border-teal' : 'border-line'}`}>
        <CameraPermissionGate>
          <CameraView
            ref={cameraRef}
            style={StyleSheet.absoluteFill}
            facing="back"
            // most fiscal receipts print a Data Matrix, some printers a QR
            barcodeScannerSettings={{ barcodeTypes: ['datamatrix', 'qr'] }}
            onBarcodeScanned={hasCode ? undefined : handleBarcodeScanned}
            onCameraReady={() => setIsCameraReady(true)}
          />
        </CameraPermissionGate>
      </View>
      {hasCode ? (
        <ActionButton
          label={t('takePhoto')}
          loadingLabel={t('takingPhoto')}
          loading={isCapturing}
          disabled={!isCameraReady}
          onPress={() => void handleCapture()}
        />
      ) : null}
    </View>
  );
};
