import { useMemo } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { useWatchlistProductsInfiniteQuery } from '@/api/queries/watchlist/watchlist.queries';
import { AccountError } from '@/components/indicators/account-error/account-error.component';
import { GuestFavourites } from '@/components/lists/guest-favourites/guest-favourites.component';
import { ProductList } from '@/components/lists/product-list/product-list.component';
import { useAuth } from '@/context/auth/useAuth.hook';

// the followed products at today's prices, with the same actions as search
const AccountFavourites = () => {
  const t = useTranslations('Followed');
  const ts = useTranslations('Search');
  const productsQuery = useWatchlistProductsInfiniteQuery();

  const products = useMemo(() => productsQuery.data?.pages.flatMap((page) => page.items) ?? [], [productsQuery.data]);

  return (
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
  );
};

// My products: the account's, or signed out the phone's. An account that
// didn't load is neither
const FollowedScreen = () => {
  const { isAuthenticated, isUserFailed } = useAuth();
  return (
    <SafeAreaView edges={['bottom']} className="flex-1 bg-background">
      {isAuthenticated ? (
        <AccountFavourites />
      ) : isUserFailed ? (
        <View className="px-5 py-6">
          <AccountError />
        </View>
      ) : (
        <GuestFavourites />
      )}
    </SafeAreaView>
  );
};

export default FollowedScreen;
