import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { useChainPageQuery, useProductsInfiniteQuery } from '@/api/queries/landing/landing.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { MapButton } from '@/components/buttons/map-button/map-button.component';
import { MapLink } from '@/components/home/map-link';
import { ChainLogo } from '@/components/indicators/chain-logo/chain-logo.component';
import { ScreenLoader } from '@/components/indicators/screen-loader/screen-loader.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { ChainStoreList } from '@/components/lists/chain-store-list/chain-store-list.component';
import { ProductList } from '@/components/lists/product-list/product-list.component';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';

// A chain: logo, its stores on the map or as a list (opened on demand, by town), and everything it
// prices today, promotions first
const ChainScreen = () => {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const t = useTranslations('ChainPage');
  const ts = useTranslations('Search');
  const chainQuery = useChainPageQuery(slug);
  const productsQuery = useProductsInfiniteQuery({ chain: slug });

  const [isStoresOpen, setIsStoresOpen] = useState(false);

  const products = useMemo(() => productsQuery.data?.pages.flatMap((page) => page.items) ?? [], [productsQuery.data]);

  const page = chainQuery.data;

  if (chainQuery.isLoading) return <ScreenLoader />;

  if (!page) {
    return (
      <View className="flex-1 gap-3 bg-background px-5 py-6">
        <FormBanner tone="error">{t('unavailable')}</FormBanner>
        {ErrorHelpers.isMissing(chainQuery.error) ? null : (
          <ActionButton variant="secondary" label={ts('retry')} onPress={() => void chainQuery.refetch()} />
        )}
      </View>
    );
  }

  const { chain } = page;

  return (
    <SafeAreaView edges={['bottom']} className="flex-1 bg-background">
      <ProductList
        products={products}
        isLoading={productsQuery.isLoading}
        isError={productsQuery.isError}
        errorText={t('unavailable')}
        retry={{ label: ts('retry'), onPress: () => void productsQuery.refetch() }}
        isNextPageError={productsQuery.isFetchNextPageError}
        hasNextPage={productsQuery.hasNextPage}
        isFetchingNextPage={productsQuery.isFetchingNextPage}
        fetchNextPage={() => void productsQuery.fetchNextPage()}
        header={
          <View className="gap-4 pb-1 pt-4">
            <View className="flex-row items-center gap-4 px-5">
              <ChainLogo chain={chain} size={40} />
              <View className="flex-1 gap-0.5">
                <Text accessibilityRole="header" className="text-2xl font-semibold text-foreground">
                  {chain.name}
                </Text>
                {page.stores.length > 0 ? (
                  <Text className="text-sm text-slate">
                    {page.cities.length > 0
                      ? t('storesInTowns', { count: page.stores.length, towns: page.cities.length })
                      : t('stores', { count: page.stores.length })}
                  </Text>
                ) : null}
              </View>
            </View>
            {page.stores.length > 0 ? (
              <View className="flex-row flex-wrap items-center gap-x-6 gap-y-3 px-5">
                {/* the map takes exact pins only */}
                {page.stores.some((s) => !s.approximate && s.lat != null && s.lng != null) ? (
                  <MapLink chainId={chain.id}>
                    {({ isLoading, open }) => <MapButton isLoading={isLoading} chainName={chain.name} onPress={open} />}
                  </MapLink>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: isStoresOpen }}
                  onPress={() => setIsStoresOpen((open) => !open)}
                  hitSlop={6}
                >
                  <Text className="text-sm font-medium text-teal">
                    {isStoresOpen ? t('hideStores') : t('showStores')}
                  </Text>
                </Pressable>
              </View>
            ) : null}
            {isStoresOpen ? <ChainStoreList chainName={chain.name} stores={page.stores} cities={page.cities} /> : null}
            <Text accessibilityRole="header" className="px-5 pt-2 text-lg font-semibold text-foreground">
              {t('everything', { chain: chain.name })}
            </Text>
          </View>
        }
      />
    </SafeAreaView>
  );
};

export default ChainScreen;
