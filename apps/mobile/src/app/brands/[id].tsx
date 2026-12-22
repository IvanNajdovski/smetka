import { ApiError } from '@smetka/api-client';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import {
  PRODUCTS_PAGE_SIZE,
  useBrandPageQuery,
  useProductsInfiniteQuery,
} from '@/api/queries/landing/landing.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { BrandLogo } from '@/components/indicators/brand-logo/brand-logo.component';
import { ScreenLoader } from '@/components/indicators/screen-loader/screen-loader.component';
import { FilterChips } from '@/components/inputs/filter-chips/filter-chips.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { SearchInput } from '@/components/inputs/search-input/search-input.component';
import { ProductList } from '@/components/lists/product-list/product-list.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { useDebounce } from '@/hooks/use-debounce/use-debounce.hook';
import { MIN_SEARCH_LENGTH, SEARCH_DEBOUNCE_MS } from '@/utils/constants/search.constants';
import { localName } from '@/utils/helpers/locale-name.helpers';

// A brand: logo, maker, counts, a search (only when its products don't fit
// one page), its categories as chips, its products priced today, and after
// the last one, similar brands
const BrandScreen = () => {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { locale } = useLocale();
  const t = useTranslations('BrandPage');
  const ts = useTranslations('Search');
  const brandQuery = useBrandPageQuery(id);

  const [categoryId, setCategoryId] = useState<string>();
  const [search, setSearch] = useState('');
  const debounced = useDebounce(search.trim(), SEARCH_DEBOUNCE_MS);
  const q = debounced.length >= MIN_SEARCH_LENGTH ? debounced : undefined;

  const productsQuery = useProductsInfiniteQuery({ brandId: id, categoryId, q });
  // a new category or search shows the loader, not the previous one's products
  const isSwitching = productsQuery.isPlaceholderData;
  const products = useMemo(
    () => (isSwitching ? [] : (productsQuery.data?.pages.flatMap((page) => page.items) ?? [])),
    [productsQuery.data, isSwitching],
  );

  const page = brandQuery.data;

  if (brandQuery.isLoading) return <ScreenLoader />;

  if (!page) {
    const isMissing = brandQuery.error instanceof ApiError && [400, 404].includes(brandQuery.error.status);
    return (
      <View className="flex-1 gap-3 bg-background px-5 py-6">
        <FormBanner tone="error">{t(isMissing ? 'unavailable' : 'loadError')}</FormBanner>
        {isMissing ? null : (
          <ActionButton variant="secondary" label={t('retry')} onPress={() => void brandQuery.refetch()} />
        )}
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
        isLoading={productsQuery.isLoading || isSwitching}
        isError={productsQuery.isError}
        errorText={t('productsError')}
        retry={{ label: t('retry'), onPress: () => void productsQuery.refetch() }}
        dismissKeyboardOnScroll
        emptyText={q ? ts('noResults', { q }) : t('empty', { brand: name })}
        hasNextPage={productsQuery.hasNextPage}
        isFetchingNextPage={productsQuery.isFetchingNextPage}
        fetchNextPage={() => void productsQuery.fetchNextPage()}
        isNextPageError={productsQuery.isFetchNextPageError}
        footer={
          page.similarBrands.length > 0 ? (
            <View className="gap-2 pt-6">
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
          ) : undefined
        }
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
            {page.productCount > PRODUCTS_PAGE_SIZE ? (
              <View className="px-5">
                <SearchInput label={t('search', { brand: name })} value={search} onChange={setSearch} />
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
                    label: `${localName(locale, { mk: c.name, en: c.nameEn, sq: c.nameSq })} · ${c.productCount}`,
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
