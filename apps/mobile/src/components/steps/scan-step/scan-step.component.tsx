import { MAX_RECEIPT_PHOTOS } from '@smetka/validation';
import { CameraView } from 'expo-camera';
import type { BarcodeScanningResult } from 'expo-camera';
import { useRef, useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { CameraPermissionGate } from '@/components/layouts/camera-permission-gate/camera-permission-gate.component';
import { useGeminiConsent } from '@/hooks/use-gemini-consent/use-gemini-consent.hook';
import { pickReceiptPictureSize } from '@/utils/helpers/picture-size.helpers';
import { isFiscalReceiptQr } from '@/utils/helpers/qr-payload.helpers';

import type { IScanStepProps } from './scan-step.types';

// the server takes about 3.3 MB of JPEG: a picture at the camera's full
// size (12 MP and up) is squeezed harder to fit
const SIZED_QUALITY = 0.85;
const FULL_SIZE_QUALITY = 0.5;

// One camera for the whole scan: it takes the photo of the items, then the
// same view finds the receipt's code by itself (scanned live, no second photo)
export const ScanStep = ({
  isCodeNext,
  photoCount,
  error,
  onCodeScanned,
  onPhotoTaken,
  onAddPhoto,
  onRetake,
}: IScanStepProps) => {
  const t = useTranslations('Capture');
  const { isAllowed, setIsAllowed } = useGeminiConsent();

  const cameraRef = useRef<CameraView>(null);

  const [isCameraReady, setIsCameraReady] = useState(false);
  const [pictureSize, setPictureSize] = useState<string>();
  const [isCapturing, setIsCapturing] = useState(false);
  const [hasCaptureFailed, setHasCaptureFailed] = useState(false);
  const [isOtherCode, setIsOtherCode] = useState(false);

  const message = error
    ? t(`errors.${error}`)
    : isCodeNext
      ? isOtherCode
        ? t('notAReceipt')
        : undefined
      : hasCaptureFailed
        ? t('photoFailed')
        : undefined;

  // fires repeatedly while a code is in view; the capture reducer ignores
  // everything after the first accepted scan
  const handleBarcodeScanned = ({ data, raw }: BarcodeScanningResult) => {
    // Android can leave `data` empty for a code with binary in it; `raw` has the text then
    const payload = [data, raw].find((text) => text && isFiscalReceiptQr(text));
    if (payload) onCodeScanned(payload);
    else setIsOtherCode(true);
  };

  // the sizes are only known once the camera runs; without a fitting one it
  // stays at the camera's default
  const handleCameraReady = async () => {
    if (!pictureSize) {
      const sizes = await cameraRef.current?.getAvailablePictureSizesAsync().catch(() => []);
      setPictureSize(pickReceiptPictureSize(sizes ?? []));
    }
    setIsCameraReady(true);
  };

  const handleCapture = async () => {
    if (!cameraRef.current) return;
    setIsCapturing(true);
    setHasCaptureFailed(false);
    setIsOtherCode(false);
    try {
      const photo = await cameraRef.current.takePictureAsync({
        // without Gemini it's never uploaded, so nothing to save on
        quality: !isAllowed ? 1 : pictureSize ? SIZED_QUALITY : FULL_SIZE_QUALITY,
        base64: isAllowed,
      });
      if (isAllowed && !photo.base64) throw new Error('The camera returned no picture data');
      onPhotoTaken({ uri: photo.uri, base64: isAllowed ? photo.base64 : undefined });
    } catch {
      setHasCaptureFailed(true);
    } finally {
      setIsCapturing(false);
    }
  };

  return (
    <View className="flex-1 gap-4 px-5 pb-4">
      <View accessibilityLiveRegion="polite" className="gap-1">
        <Text className="text-xl font-semibold text-foreground">{isCodeNext ? t('qrTitle', { count: photoCount }) : photoCount > 0 ? t('nextPhotoTitle', { number: photoCount + 1 }) : t('photoTitle')}</Text>
        <Text className="text-base text-slate">{isCodeNext ? t('qrText') : photoCount > 0 ? t('nextPhotoText') : t('photoText')}</Text>
      </View>
      {message ? <FormBanner tone="warning">{message}</FormBanner> : null}
      <View className={`flex-1 overflow-hidden rounded-2xl border-2 ${isCodeNext ? 'border-teal' : 'border-line'}`}>
        <CameraPermissionGate>
          <CameraView
            ref={cameraRef}
            style={StyleSheet.absoluteFill}
            facing="back"
            // most fiscal receipts print a Data Matrix, some printers a QR
            barcodeScannerSettings={{ barcodeTypes: ['datamatrix', 'qr'] }}
            onBarcodeScanned={isCodeNext ? handleBarcodeScanned : undefined}
            pictureSize={pictureSize}
            onCameraReady={() => void handleCameraReady()}
          />
        </CameraPermissionGate>
      </View>
      {isCodeNext ? (
        <View className="gap-2">
          {photoCount < MAX_RECEIPT_PHOTOS ? (
            <ActionButton label={t('addPhoto')} variant="secondary" onPress={onAddPhoto} />
          ) : null}
          <ActionButton label={t('retake')} variant="secondary" onPress={onRetake} />
        </View>
      ) : (
        <>
          {/* decided before the photo: it's what the photo is taken for */}
          <View className="flex-row items-center gap-3">
            <Text className="flex-1 text-sm text-foreground">{t('allowGemini')}</Text>
            <Switch
              accessibilityLabel={t('allowGemini')}
              disabled={isCapturing}
              value={isAllowed}
              onValueChange={setIsAllowed}
            />
          </View>
          <ActionButton
            label={t('takePhoto')}
            loadingLabel={t('takingPhoto')}
            loading={isCapturing}
            disabled={!isCameraReady}
            onPress={() => void handleCapture()}
          />
        </>
      )}
    </View>
  );
};
