import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useProductsInfiniteQuery } from '@/api/queries/landing/landing.queries';
import { ProductPhotoButton } from '@/components/buttons/product-photo-button/product-photo-button.component';
import { SearchInput } from '@/components/inputs/search-input/search-input.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { useDebounce } from '@/hooks/use-debounce/use-debounce.hook';
import { MIN_SEARCH_LENGTH, SEARCH_DEBOUNCE_MS } from '@/utils/constants/search.constants';
import { formatDenars } from '@/utils/helpers/format.helpers';
import { localName } from '@/utils/helpers/locale-name.helpers';

import type { IShopProductSearchProps } from './shop-product-search.types';

// Shopping's "Add products" (apps/web's shop-product-search): a debounced
// name search (500 ms, 2 letters, as Search), the first page of matches with
// a + that turns into ✓ once the product is on the trip.
export const ShopProductSearch = ({ has, onToggle, onDone }: IShopProductSearchProps) => {
  const t = useTranslations('Shop');
  const { locale } = useLocale();
  const [search, setSearch] = useState('');
  const debounced = useDebounce(search.trim(), SEARCH_DEBOUNCE_MS);
  const q = debounced.length >= MIN_SEARCH_LENGTH ? debounced : '';
  const query = useProductsInfiniteQuery({ q }, q.length > 0);
  const products = useMemo(() => query.data?.pages[0]?.items ?? [], [query.data]);

  return (
    <View className="gap-3 rounded-card border border-line bg-surface p-4">
      <View className="flex-row items-center justify-between">
        <Text className="font-semibold text-foreground">{t('addProducts')}</Text>
        <Pressable accessibilityRole="button" hitSlop={10} onPress={onDone}>
          <Text className="font-semibold text-teal">{t('done')}</Text>
        </Pressable>
      </View>
      <SearchInput label={t('search')} value={search} onChange={setSearch} autoFocus />
      {q && query.isFetching && !query.data ? <ActivityIndicator className="py-4 text-teal" /> : null}
      {products.map((product) => {
        const name = localName(locale, { mk: product.name, en: product.nameEn });
        const isOn = has(product.goldProductId);
        return (
          <View key={product.goldProductId} className="flex-row items-center gap-3 border-b border-line pb-2">
            <ProductPhotoButton imageUrl={product.imageUrl} name={name} productId={product.goldProductId} size={44} />
            <Pressable
              accessibilityRole="link"
              className="flex-1"
              onPress={() => router.push({ pathname: '/products/[id]', params: { id: product.goldProductId } })}
            >
              <Text numberOfLines={2} className="text-sm text-foreground">
                {name}
              </Text>
              <Text className="text-xs text-slate">{formatDenars(product.price, locale)}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t(isOn ? 'removeNamed' : 'addNamed', { name })}
              accessibilityState={{ selected: isOn }}
              hitSlop={6}
              onPress={() =>
                onToggle({ id: product.goldProductId, name: product.name, nameEn: product.nameEn, imageUrl: product.imageUrl })
              }
              className={`h-10 w-10 items-center justify-center rounded-control border ${isOn ? 'border-teal bg-teal-soft' : 'border-line'}`}
            >
              <Text className={`text-lg ${isOn ? 'text-teal' : 'text-foreground'}`}>{isOn ? '✓' : '+'}</Text>
            </Pressable>
          </View>
        );
      })}
    </View>
  );
};
