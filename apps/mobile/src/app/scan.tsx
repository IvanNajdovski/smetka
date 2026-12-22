import { CameraView } from 'expo-camera';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { useProductsInfiniteQuery } from '@/api/queries/landing/landing.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { CameraPermissionGate } from '@/components/layouts/camera-permission-gate/camera-permission-gate.component';
import { ProductList } from '@/components/lists/product-list/product-list.component';
import { useAuth } from '@/context/auth/useAuth.hook';
import { RECEIPTS_ENABLED } from '@/utils/constants/features.constants';

export default function ScanScreen() {
  const t = useTranslations();
  const { isAuthenticated } = useAuth();
  const [active, setActive] = useState(false);
  const [code, setCode] = useState('');
  const locked = useRef(false);
  const query = useProductsInfiniteQuery({ q: code }, !!code);
  useFocusEffect(
    useCallback(() => {
      setActive(true);
      return () => setActive(false);
    }, []),
  );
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
              onPress={() => {
                locked.current = false;
                setCode('');
              }}
            />
          </View>
          <ProductList
            products={query.isPlaceholderData ? [] : (query.data?.pages.flatMap((page) => page.items) ?? [])}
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
              onBarcodeScanned={({ data }) => {
                if (locked.current || !/^(?:\d{8}|\d{12,14})$/.test(data)) return;
                locked.current = true;
                setCode(data);
              }}
            />
          </CameraPermissionGate>
        </View>
      ) : null}
    </SafeAreaView>
  );
}
