import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useListProductsQuery } from '@/api/queries/landing/landing.queries';
import { AppIcon } from '@/components/icons/app-icon/app-icon.component';
import { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';
import { ProductList } from '@/components/lists/product-list/product-list.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { useGuestFavourites } from '@/hooks/use-guest-favourites/use-guest-favourites.hook';
import { localName } from '@/utils/helpers/locale-name.helpers';

// My products, signed out: the favourites kept on the phone, the last added
// first; the ones nobody prices today by name, so they can be removed too
export const GuestFavourites = () => {
  const t = useTranslations('Followed');
  const ts = useTranslations('Search');
  const actions = useTranslations('ProductActions');
  const { locale } = useLocale();
  const { favourites, toggle } = useGuestFavourites();

  const ids = useMemo(() => favourites.map(({ id }) => id), [favourites]);
  const productsQuery = useListProductsQuery(ids);

  const newest = [...favourites].reverse();
  const priced = new Map(productsQuery.data?.items.map((item) => [item.goldProductId, item]));
  const products = newest.flatMap(({ id }) => priced.get(id) ?? []);
  const isAnswered = productsQuery.isSuccess && !productsQuery.isPlaceholderData;
  const unpriced = isAnswered ? newest.filter(({ id }) => !priced.has(id)) : [];

  return (
    <ProductList
      products={products}
      isLoading={productsQuery.isLoading}
      isError={productsQuery.isError}
      errorText={t('loadError')}
      retry={{ label: ts('retry'), onPress: () => void productsQuery.refetch() }}
      emptyText={favourites.length === 0 ? t('emptyGuest') : undefined}
      hasNextPage={false}
      isFetchingNextPage={false}
      fetchNextPage={() => undefined}
      header={
        <Pressable accessibilityRole="link" onPress={() => router.push('/login')} className="px-5 py-4">
          <Text className="text-sm text-slate">
            {t('guestHint')} <Text className="font-medium text-teal">{t('logIn')} →</Text>
          </Text>
        </Pressable>
      }
      footer={
        unpriced.length > 0 ? (
          <View className="px-5 pt-6">
            <Text accessibilityRole="header" className="text-lg font-semibold text-foreground">
              {t('unpriced')}
            </Text>
            {unpriced.map((product) => (
              <View key={product.id} className="flex-row items-center gap-3 border-b border-line py-3">
                <Text className="flex-1 text-base text-foreground">
                  {localName(locale, { mk: product.name, en: product.nameEn })}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${actions('remove')}: ${product.name}`}
                  hitSlop={12}
                  onPress={() => void toggle(product)}
                >
                  <AppIcon name={AppIconEnum.HeartSolid} token="teal" size={20} />
                </Pressable>
              </View>
            ))}
          </View>
        ) : undefined
      }
    />
  );
};
