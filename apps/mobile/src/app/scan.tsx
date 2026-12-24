import { CameraView } from 'expo-camera';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { CameraPermissionGate } from '@/components/layouts/camera-permission-gate/camera-permission-gate.component';
import { ProductDetails } from '@/components/layouts/product-details/product-details.component';
import { ProductList } from '@/components/lists/product-list/product-list.component';
import { useAuth } from '@/context/auth/useAuth.hook';
import { useBarcodeScan } from '@/hooks/use-barcode-scan/use-barcode-scan.hook';
import { RECEIPTS_ENABLED } from '@/utils/constants/features.constants';

// short enough that the chains' prices start on the first screen
const SCANNED_PHOTO_HEIGHT = 160;

export default function ScanScreen() {
  const t = useTranslations();
  const { isAuthenticated } = useAuth();
  const [active, setActive] = useState(false);
  const { code, query, products, scanned, handleScan, rescan, handleMerged } = useBarcodeScan();
  useFocusEffect(
    useCallback(() => {
      setActive(true);
      return () => setActive(false);
    }, []),
  );
  if (scanned) {
    // a barcode belongs to one product: show it, not a card that leads to it
    return (
      <SafeAreaView edges={['bottom']} className="flex-1 bg-background">
        <ProductDetails
          key={scanned.goldProductId}
          goldProductId={scanned.goldProductId}
          listed={scanned.listed}
          onMerged={handleMerged}
          photoHeight={SCANNED_PHOTO_HEIGHT}
        />
        <View className="border-t border-line px-5 py-3">
          <ActionButton variant="secondary" label={t('Today.rescan')} onPress={rescan} />
        </View>
      </SafeAreaView>
    );
  }
  return (
    <SafeAreaView edges={['bottom']} className="flex-1 gap-4 bg-background py-4">
      <View className="gap-3 px-5">
        {RECEIPTS_ENABLED ? (
          <ActionButton
            label={t('Today.receipt')}
            onPress={() => router.replace(isAuthenticated ? '/capture' : '/login')}
          />
        ) : null}
        <Text className="text-xl font-semibold text-foreground">{t('Today.barcode')}</Text>
        <Text className="text-base text-slate">{code || t('Today.aim')}</Text>
      </View>
      {code ? (
        <>
          <View className="px-5">
            <ActionButton
              variant="secondary"
              label={t('Today.rescan')}
              onPress={rescan}
            />
          </View>
          <ProductList
            products={products}
            isLoading={query.isPending || query.isPlaceholderData}
            isError={query.isError}
            errorText={t('Search.loadError')}
            retry={{ label: t('Search.retry'), onPress: () => void query.refetch() }}
            isNextPageError={query.isFetchNextPageError}
            emptyText={t('Search.noResults', { q: code })}
            hasNextPage={query.hasNextPage}
            isFetchingNextPage={query.isFetchingNextPage}
            fetchNextPage={() => void query.fetchNextPage()}
          />
        </>
      ) : active ? (
        <View className="mx-5 flex-1 overflow-hidden rounded-2xl">
          <CameraPermissionGate explanation={t('Today.aim')}>
            <CameraView
              style={StyleSheet.absoluteFill}
              barcodeScannerSettings={{ barcodeTypes: ['ean8', 'ean13', 'upc_a', 'itf14'] }}
              onBarcodeScanned={({ data }) => handleScan(data)}
            />
          </CameraPermissionGate>
        </View>
      ) : null}
    </SafeAreaView>
  );
}
