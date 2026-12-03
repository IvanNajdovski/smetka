import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { useBrandPageQuery, useProductsInfiniteQuery } from '@/api/queries/landing/landing.queries';
import { BrandLogo } from '@/components/indicators/brand-logo/brand-logo.component';
import { ScreenLoader } from '@/components/indicators/screen-loader/screen-loader.component';
import { FilterChips } from '@/components/inputs/filter-chips/filter-chips.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { ProductList } from '@/components/lists/product-list/product-list.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { localName } from '@/utils/helpers/locale-name.helpers';

// A brand: logo, maker, counts, its categories as chips, its products
// priced today, and similar brands
const BrandScreen = () => {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { locale } = useLocale();
  const t = useTranslations('BrandPage');
  const brandQuery = useBrandPageQuery(id);

  const [categoryId, setCategoryId] = useState<string>();

  const productsQuery = useProductsInfiniteQuery({ brandId: id, categoryId });
  const products = useMemo(() => productsQuery.data?.pages.flatMap((page) => page.items) ?? [], [productsQuery.data]);

  const page = brandQuery.data;

  if (brandQuery.isLoading) return <ScreenLoader />;

  if (!page) {
    return (
      <View className="flex-1 bg-background px-5 py-6">
        <FormBanner tone="error">{t('unavailable')}</FormBanner>
      </View>
    );
  }

  const { brand } = page;
  const name = localName(locale, { mk: brand.name, en: brand.nameEn });
  const maker = brand.privateLabelChain
    ? t('ownBrand', { chain: brand.privateLabelChain.name })
    : brand.manufacturer
      ? localName(locale, { mk: brand.manufacturer.name, en: brand.manufacturer.nameEn })
      : undefined;

  return (
    <SafeAreaView edges={['bottom']} className="flex-1 bg-background">
      <ProductList
        products={products}
        isLoading={productsQuery.isLoading}
        isError={productsQuery.isError}
        errorText={t('unavailable')}
        emptyText={t('empty', { brand: name })}
        hasNextPage={productsQuery.hasNextPage}
        isFetchingNextPage={productsQuery.isFetchingNextPage}
        fetchNextPage={() => void productsQuery.fetchNextPage()}
        header={
          <View className="gap-4 pb-1 pt-4">
            <View className="flex-row items-center gap-4 px-5">
              <BrandLogo brand={brand} size={64} />
              <View className="flex-1 gap-1">
                <Text accessibilityRole="header" className="text-2xl font-semibold text-foreground">
                  {name}
                </Text>
                {maker ? <Text className="text-sm text-slate">{maker}</Text> : null}
                <Text className="text-sm text-slate">
                  {t('productCount', { count: page.productCount })} · {t('statChains')}: {page.chainCount}
                </Text>
              </View>
            </View>
            {page.similarBrands.length > 0 ? (
              <View className="gap-2">
                <Text className="px-5 text-sm font-medium text-foreground">{t('similar')}</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-3 px-5">
                  {page.similarBrands.map((similar) => (
                    <Pressable
                      key={similar.id}
                      accessibilityRole="link"
                      accessibilityLabel={similar.name}
                      onPress={() => router.push({ pathname: '/brands/[id]', params: { id: similar.id } })}
                      className="active:opacity-70"
                    >
                      <BrandLogo brand={similar} size={48} />
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            ) : null}
            {page.categories.length > 1 ? (
              <FilterChips
                label={t('all')}
                value={categoryId}
                onChange={setCategoryId}
                options={[
                  { label: t('all') },
                  ...page.categories.map((c) => ({
                    value: c.id,
                    label: localName(locale, { mk: c.name, en: c.nameEn, sq: c.nameSq }),
                  })),
                ]}
              />
            ) : null}
          </View>
        }
      />
    </SafeAreaView>
  );
};

export default BrandScreen;
