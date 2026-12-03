import { ActivityIndicator, FlatList, Keyboard, Text, View } from 'react-native';

import { ProductRowCard } from '@/components/cards/product-row-card/product-row-card.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';

import type { IProductListProps } from './product-list.types';

// A paged list of product rows (search, promotions, a brand's or a chain's
// products): the next page loads near the end
export const ProductList = ({
  products,
  isLoading,
  isError,
  errorText,
  emptyText,
  hasNextPage,
  isFetchingNextPage,
  fetchNextPage,
  header,
  renderActions,
  dismissKeyboardOnScroll,
}: IProductListProps) => {
  const handleEndReached = () => {
    if (hasNextPage && !isFetchingNextPage) fetchNextPage();
  };

  return (
    <FlatList
      data={products}
      keyExtractor={(product) => product.goldProductId}
      renderItem={({ item }) => (
        <View className="px-5">
          <ProductRowCard product={item} actions={renderActions?.(item)} />
        </View>
      )}
      contentContainerClassName="flex-grow pb-6"
      keyboardShouldPersistTaps="handled"
      onScrollBeginDrag={dismissKeyboardOnScroll ? Keyboard.dismiss : undefined}
      onEndReached={handleEndReached}
      onEndReachedThreshold={0.5}
      ListHeaderComponent={header}
      ListFooterComponent={isFetchingNextPage || isLoading ? <ActivityIndicator className="py-6 text-teal" /> : null}
      ListEmptyComponent={
        isError ? (
          <View className="px-5 py-4">
            <FormBanner tone="error">{errorText}</FormBanner>
          </View>
        ) : !isLoading && emptyText ? (
          <Text className="px-5 py-6 text-base text-slate">{emptyText}</Text>
        ) : null
      }
    />
  );
};
