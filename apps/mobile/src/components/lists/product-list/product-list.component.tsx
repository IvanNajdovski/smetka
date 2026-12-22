import { ActivityIndicator, FlatList, Keyboard, Text, View } from 'react-native';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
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
  const handleEndReached = () => {
    // after a failure only the button tries again: the footer's new height
    // counts as reaching the end once more, and would retry forever
    if (hasNextPage && !isFetchingNextPage && !isNextPageError) fetchNextPage();
  };

  return (
    <FlatList
      data={products}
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
        isFetchingNextPage || isLoading ? (
          <ActivityIndicator className="py-6 text-teal" />
        ) : isNextPageError ? (
          <View className="gap-3 px-5 py-4">
            <FormBanner tone="error">{errorText}</FormBanner>
            {retry ? <ActionButton variant="secondary" label={retry.label} onPress={fetchNextPage} /> : null}
          </View>
        ) : hasNextPage ? null : (
          footer
        )
      }
      ListEmptyComponent={
        isError ? (
          <View className="gap-3 px-5 py-4">
            <FormBanner tone="error">{errorText}</FormBanner>
            {retry ? <ActionButton variant="secondary" label={retry.label} onPress={retry.onPress} /> : null}
          </View>
        ) : !isLoading && emptyText ? (
          <Text className="px-5 py-6 text-base text-slate">{emptyText}</Text>
        ) : null
      }
    />
  );
};
