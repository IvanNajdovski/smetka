import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useListProductsQuery } from '@/api/queries/landing/landing.queries';
import { ProductPhotoButton } from '@/components/buttons/product-photo-button/product-photo-button.component';
import { AppIcon } from '@/components/icons/app-icon/app-icon.component';
import { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';
import { ProductList } from '@/components/lists/product-list/product-list.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { useGuestFavourites } from '@/hooks/use-guest-favourites/use-guest-favourites.hook';
import { localName } from '@/utils/helpers/locale-name.helpers';

// My products, signed out: the favourites kept on the phone, the last added
// first. One without a price (nobody sells it today, or the prices didn't
// load) still shows, as the phone has it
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
  const unpriced = newest.filter(({ id }) => !priced.has(id));

  return (
    <ProductList
      products={products}
      isLoading={false}
      isError={productsQuery.isError}
      errorText={t('pricesError')}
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
          <View className="px-5">
            {isAnswered ? (
              <Text accessibilityRole="header" className="pt-6 text-lg font-semibold text-foreground">
                {t('unpriced')}
              </Text>
            ) : null}
            {unpriced.map((product) => {
              const name = localName(locale, { mk: product.name, en: product.nameEn });
              return (
                <View key={product.id} className="flex-row items-center gap-3 border-b border-line py-3.5">
                  <ProductPhotoButton imageUrl={product.imageUrl} name={name} productId={product.id} size={72} />
                  <Pressable
                    accessibilityRole="link"
                    className="flex-1"
                    onPress={() => router.push({ pathname: '/products/[id]', params: { id: product.id } })}
                  >
                    <Text numberOfLines={2} className="text-[15px] font-medium leading-5 text-foreground">
                      {name}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${actions('remove')}: ${name}`}
                    hitSlop={12}
                    onPress={() => void toggle(product)}
                  >
                    <AppIcon name={AppIconEnum.HeartSolid} token="teal" size={20} />
                  </Pressable>
                </View>
              );
            })}
          </View>
        ) : undefined
      }
    />
  );
};
