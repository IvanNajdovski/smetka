import { useMemo } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { useWatchlistProductsInfiniteQuery, useWatchlistQuietQuery } from '@/api/queries/watchlist/watchlist.queries';
import { NotifyBellButton } from '@/components/buttons/notify-bell-button/notify-bell-button.component';
import { ProductList } from '@/components/lists/product-list/product-list.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { localName } from '@/utils/helpers/locale-name.helpers';

// My products: the followed products at today's prices, each with its bell
const FollowedScreen = () => {
  const { locale } = useLocale();
  const t = useTranslations('Followed');
  const productsQuery = useWatchlistProductsInfiniteQuery();
  const quietQuery = useWatchlistQuietQuery(true);

  const products = useMemo(() => productsQuery.data?.pages.flatMap((page) => page.items) ?? [], [productsQuery.data]);
  const quiet = useMemo(() => new Set(quietQuery.data ?? []), [quietQuery.data]);

  return (
    <SafeAreaView edges={['bottom']} className="flex-1 bg-background">
      <ProductList
        products={products}
        isLoading={productsQuery.isLoading}
        isError={productsQuery.isError}
        errorText={t('loadError')}
        emptyText={t('empty')}
        hasNextPage={productsQuery.hasNextPage}
        isFetchingNextPage={productsQuery.isFetchingNextPage}
        fetchNextPage={() => void productsQuery.fetchNextPage()}
        renderActions={(product) => (
          <NotifyBellButton
            goldProductId={product.goldProductId}
            name={localName(locale, { mk: product.name, en: product.nameEn })}
            isQuiet={quiet.has(product.goldProductId)}
          />
        )}
      />
    </SafeAreaView>
  );
};

export default FollowedScreen;
