import { CameraView } from 'expo-camera';
import type { BarcodeScanningResult } from 'expo-camera';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { CameraPermissionGate } from '@/components/layouts/camera-permission-gate/camera-permission-gate.component';
import { isFiscalReceiptQr } from '@/utils/helpers/qr-payload.helpers';

import { QR_SCAN_NOT_A_RECEIPT_MESSAGE } from './qr-scan-step.constants';
import type { IQrScanStepProps } from './qr-scan-step.types';

export const QrScanStep = ({ error, onScanned }: IQrScanStepProps) => {
  const [hint, setHint] = useState<string>();

  const message = error ?? hint;

  // fires repeatedly while a code is in view; the capture reducer ignores
  // everything after the first accepted scan
  const handleBarcodeScanned = ({ data }: BarcodeScanningResult) => {
    if (isFiscalReceiptQr(data)) {
      onScanned(data);
    } else {
      setHint(QR_SCAN_NOT_A_RECEIPT_MESSAGE);
    }
  };

  return (
    <View className="flex-1 gap-4 px-5 pb-4">
      <View className="gap-1">
        <Text className="text-xl font-semibold text-foreground">1. Scan the receipt’s code</Text>
        <Text className="text-base text-slate">Point the camera at the square code at the bottom of the receipt.</Text>
      </View>
      {message ? <FormBanner tone="warning">{message}</FormBanner> : null}
      <View className="flex-1 overflow-hidden rounded-2xl border border-ink-2">
        <CameraPermissionGate>
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            // most fiscal receipts print a Data Matrix, some printers a QR
            barcodeScannerSettings={{ barcodeTypes: ['datamatrix', 'qr'] }}
            onBarcodeScanned={handleBarcodeScanned}
          />
        </CameraPermissionGate>
      </View>
    </View>
  );
};
