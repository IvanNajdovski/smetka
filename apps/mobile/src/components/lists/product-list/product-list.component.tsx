import { ActivityIndicator, FlatList, Keyboard, Text, View } from 'react-native';
import { LISTING_MAX_PRODUCTS } from '@smetka/validation';
import { useTranslations } from 'use-intl';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { ProductRowCard } from '@/components/cards/product-row-card/product-row-card.component';
import { RowSkeleton } from '@/components/indicators/row-skeleton/row-skeleton.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';

import type { IProductListProps } from './product-list.types';

// A paged list of product rows (search, promotions, a brand's or a chain's
// products): the next page loads near the end; the first one (a new filter's
// too) shows skeleton rows
export const ProductList = ({
  products,
  isLoading,
  isError,
  errorText,
  retry,
  emptyText,
  hasNextPage,
  isFetchingNextPage,
  fetchNextPage,
  isNextPageError = false,
  header,
  footer,
  dismissKeyboardOnScroll,
}: IProductListProps) => {
  const t = useTranslations('Common');
  const handleEndReached = () => {
    // after a failure only the button tries again: the footer's new height
    // counts as reaching the end once more, and would retry forever
    if (hasNextPage && !isFetchingNextPage && !isNextPageError) fetchNextPage();
  };

  return (
    <FlatList
      data={isLoading ? [] : products}
      keyExtractor={(product) => product.goldProductId}
      renderItem={({ item }) => (
        <View className="px-5">
          <ProductRowCard product={item} />
        </View>
      )}
      contentContainerClassName="flex-grow pb-6"
      keyboardShouldPersistTaps="handled"
      onScrollBeginDrag={dismissKeyboardOnScroll ? Keyboard.dismiss : undefined}
      onEndReached={handleEndReached}
      onEndReachedThreshold={0.5}
      ListHeaderComponent={header}
      ListFooterComponent={
        isLoading ? null : isFetchingNextPage ? (
          <ActivityIndicator className="py-6 text-teal" />
        ) : isNextPageError ? (
          <View className="gap-3 px-5 py-4">
            <FormBanner tone="error">{errorText}</FormBanner>
            {retry ? <ActionButton variant="secondary" label={retry.label} onPress={fetchNextPage} /> : null}
          </View>
        ) : hasNextPage ? null : products.length >= LISTING_MAX_PRODUCTS ? (
          <Text className="px-5 py-6 text-base text-slate">{t('narrowList')}</Text>
        ) : (
          footer
        )
      }
      ListEmptyComponent={
        isError ? (
          <View className="gap-3 px-5 py-4">
            <FormBanner tone="error">{errorText}</FormBanner>
            {retry ? <ActionButton variant="secondary" label={retry.label} onPress={retry.onPress} /> : null}
          </View>
        ) : isLoading ? (
          <View className="px-5">
            <RowSkeleton photoSize={72} />
          </View>
        ) : emptyText ? (
          <Text className="px-5 py-6 text-base text-slate">{emptyText}</Text>
        ) : null
      }
    />
  );
};
