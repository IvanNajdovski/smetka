import { useMemo } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { useWatchlistProductsInfiniteQuery } from '@/api/queries/watchlist/watchlist.queries';
import { ProductList } from '@/components/lists/product-list/product-list.component';

// My products: the followed products at today's prices, with the same actions as search
const FollowedScreen = () => {
  const t = useTranslations('Followed');
  const ts = useTranslations('Search');
  const productsQuery = useWatchlistProductsInfiniteQuery();

  const products = useMemo(() => productsQuery.data?.pages.flatMap((page) => page.items) ?? [], [productsQuery.data]);

  return (
    <SafeAreaView edges={['bottom']} className="flex-1 bg-background">
      <ProductList
        products={products}
        isLoading={productsQuery.isLoading}
        isError={productsQuery.isError}
        errorText={t('loadError')}
        retry={{ label: ts('retry'), onPress: () => void productsQuery.refetch() }}
        isNextPageError={productsQuery.isFetchNextPageError}
        emptyText={t('empty')}
        hasNextPage={productsQuery.hasNextPage}
        isFetchingNextPage={productsQuery.isFetchingNextPage}
        fetchNextPage={() => void productsQuery.fetchNextPage()}
      />
    </SafeAreaView>
  );
};

export default FollowedScreen;
