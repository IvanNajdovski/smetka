import { MAX_RECEIPT_PHOTOS } from '@smetka/validation';
import { CameraView } from 'expo-camera';
import type { BarcodeScanningResult } from 'expo-camera';
import { useRef, useState } from 'react';
import { StyleSheet, Switch, Text, Vibration, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { AppIcon } from '@/components/icons/app-icon/app-icon.component';
import { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';
import { CodeFrame } from '@/components/indicators/code-frame/code-frame.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { SegmentedControl } from '@/components/inputs/segmented-control/segmented-control.component';
import { CameraPermissionGate } from '@/components/layouts/camera-permission-gate/camera-permission-gate.component';
import { ReceiptPhotoStrip } from '@/components/lists/receipt-photo-strip/receipt-photo-strip.component';
import { ReceiptPhotoModal } from '@/components/modals/receipt-photo-modal/receipt-photo-modal.component';
import { useGeminiConsent } from '@/hooks/use-gemini-consent/use-gemini-consent.hook';
import { pickReceiptPictureSize } from '@/utils/helpers/picture-size.helpers';
import { isFiscalReceiptQr } from '@/utils/helpers/qr-payload.helpers';

import { CODE_FOUND_VIBRATION_MS, ScanModeEnum } from './scan-step.constants';
import type { IScanStepProps } from './scan-step.types';

// the server takes about 3.3 MB of JPEG: a picture at the camera's full
// size (12 MP and up) is squeezed harder to fit
const SIZED_QUALITY = 0.85;
const FULL_SIZE_QUALITY = 0.5;

// One camera for the whole scan: it takes the photo of the items (or, for a
// long receipt, one after another until "Done"), then the same view finds the
// receipt's code by itself (scanned live, no photo of it)
export const ScanStep = ({
  isCodeNext,
  isChecking,
  isLong,
  photoUris,
  retakeIndex,
  error,
  onCodeScanned,
  onPhotoTaken,
  onAddPhoto,
  onLongChange,
  onPhotosDone,
  onRetake,
  onKeepPhoto,
  onRemovePhoto,
}: IScanStepProps) => {
  const t = useTranslations('Capture');
  const { isAllowed, setIsAllowed } = useGeminiConsent();

  const cameraRef = useRef<CameraView>(null);

  const [isCameraReady, setIsCameraReady] = useState(false);
  const [pictureSize, setPictureSize] = useState<string>();
  const [isCapturing, setIsCapturing] = useState(false);
  const [hasCaptureFailed, setHasCaptureFailed] = useState(false);
  const [isOtherCode, setIsOtherCode] = useState(false);
  const [previewIndex, setPreviewIndex] = useState<number>();

  const photoCount = photoUris.length;
  const isRetaking = retakeIndex !== undefined;
  const title = isRetaking
    ? t('retakeTitle', { number: retakeIndex + 1 })
    : photoCount > 0
      ? t('nextPhotoTitle', { number: photoCount + 1 })
      : t(isLong ? 'longTitle' : 'photoTitle');
  const text = isRetaking
    ? t('retakeText')
    : photoCount > 0
      ? t('nextPhotoText')
      : t(isLong ? 'longText' : 'photoText');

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
    if (!payload) return setIsOtherCode(true);
    Vibration.vibrate(CODE_FOUND_VIBRATION_MS);
    onCodeScanned(payload);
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
    <View className="flex-1 gap-3 px-5 pb-4">
      {photoCount > 0 ? <ReceiptPhotoStrip uris={photoUris} activeIndex={retakeIndex} onOpen={setPreviewIndex} /> : null}
      {isCodeNext ? (
        <View accessibilityLiveRegion="polite" className="flex-row items-center gap-3 rounded-card bg-teal p-4">
          <AppIcon name={AppIconEnum.QrCode} token="paper" size={36} />
          <View className="flex-1 gap-0.5">
            <Text className="text-xl font-bold text-paper">{t('qrTitle')}</Text>
            <Text className="text-sm text-paper">{t('qrText')}</Text>
          </View>
        </View>
      ) : (
        <>
          {photoCount === 0 ? (
            <SegmentedControl
              label={t('modeLabel')}
              options={[
                { value: ScanModeEnum.One, label: t('modeOne') },
                { value: ScanModeEnum.Long, label: t('modeLong') },
              ]}
              value={isLong ? ScanModeEnum.Long : ScanModeEnum.One}
              onChange={(mode) => onLongChange(mode === ScanModeEnum.Long)}
            />
          ) : null}
          <View accessibilityLiveRegion="polite" className="gap-1">
            <Text className="text-xl font-semibold text-foreground">{title}</Text>
            <Text className="text-sm text-slate">{text}</Text>
          </View>
        </>
      )}
      {message ? <FormBanner tone="warning">{message}</FormBanner> : null}
      <View className={`flex-1 overflow-hidden rounded-2xl border-2 ${isCodeNext ? 'border-teal' : 'border-line'}`}>
        <CameraPermissionGate>
          <CameraView
            ref={cameraRef}
            style={StyleSheet.absoluteFill}
            facing="back"
            // most fiscal receipts print a Data Matrix, some printers a QR
            barcodeScannerSettings={{ barcodeTypes: ['datamatrix', 'qr'] }}
            // not behind an open photo: a code in view would end the scan
            onBarcodeScanned={isCodeNext && previewIndex === undefined ? handleBarcodeScanned : undefined}
            pictureSize={pictureSize}
            onCameraReady={() => void handleCameraReady()}
          />
          {isCodeNext ? <CodeFrame /> : null}
        </CameraPermissionGate>
      </View>
      {isCodeNext ? (
        photoCount < MAX_RECEIPT_PHOTOS ? (
          <ActionButton label={t(isLong ? 'addPhoto' : 'addPhotoLong')} variant="secondary" onPress={onAddPhoto} />
        ) : null
      ) : (
        <>
          {/* decided before the first photo: Gemini reads all of a receipt's photos or none */}
          {photoCount === 0 ? (
            <View className="flex-row items-center gap-3">
              <Text className="flex-1 text-sm text-foreground">{t('allowGemini')}</Text>
              <Switch
                accessibilityLabel={t('allowGemini')}
                disabled={isCapturing || isChecking}
                value={isAllowed}
                onValueChange={setIsAllowed}
              />
            </View>
          ) : null}
          <ActionButton
            label={t('takePhoto')}
            loadingLabel={isChecking ? t('checkingPhoto') : t('takingPhoto')}
            loading={isCapturing || isChecking}
            disabled={!isCameraReady}
            onPress={() => void handleCapture()}
          />
          {isRetaking ? (
            <ActionButton label={t('keepPhoto')} variant="secondary" disabled={isCapturing || isChecking} onPress={onKeepPhoto} />
          ) : photoCount > 0 ? (
            <ActionButton label={t('photosDone')} variant="secondary" disabled={isCapturing || isChecking} onPress={onPhotosDone} />
          ) : null}
        </>
      )}
      <ReceiptPhotoModal
        uris={photoUris}
        index={previewIndex}
        onClose={() => setPreviewIndex(undefined)}
        onRetake={isCapturing || isChecking ? undefined : onRetake}
        onRemove={isCapturing || isChecking ? undefined : onRemovePhoto}
      />
    </View>
  );
};
