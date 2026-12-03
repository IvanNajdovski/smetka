import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useProductsInfiniteQuery } from '@/api/queries/landing/landing.queries';
import { BrowseLinkButton } from '@/components/buttons/browse-link-button/browse-link-button.component';
import { SearchInput } from '@/components/inputs/search-input/search-input.component';
import { ScreenShell } from '@/components/layouts/screen-shell/screen-shell.component';
import { ProductList } from '@/components/lists/product-list/product-list.component';
import { useDebounce } from '@/hooks/use-debounce/use-debounce.hook';
import { MIN_SEARCH_LENGTH, SEARCH_DEBOUNCE_MS } from '@/utils/constants/search.constants';

// Product search across every chain; with nothing typed, the ways to
// browse: promotions, brands, chains
const SearchScreen = () => {
  const t = useTranslations();

  const [search, setSearch] = useState('');

  const debounced = useDebounce(search.trim(), SEARCH_DEBOUNCE_MS);
  const q = debounced.length >= MIN_SEARCH_LENGTH ? debounced : '';
  const searchQuery = useProductsInfiniteQuery({ q }, q.length > 0);
  const products = useMemo(() => searchQuery.data?.pages.flatMap((page) => page.items) ?? [], [searchQuery.data]);
  const total = searchQuery.data?.pages[0]?.total ?? 0;

  return (
    <ScreenShell title={t('Search.title')} edges={['top']}>
      <View className="gap-2 px-5 pb-2">
        <SearchInput label={t('Search.label')} value={search} onChange={setSearch} />
        {q && !searchQuery.isLoading && !searchQuery.isError ? (
          <Text className="text-sm text-slate">{t('Search.results', { total })}</Text>
        ) : null}
      </View>
      {q ? (
        <ProductList
          products={products}
          isLoading={searchQuery.isLoading}
          isError={searchQuery.isError}
          errorText={t('Search.loadError')}
          emptyText={t('Search.noResults', { q })}
          hasNextPage={searchQuery.hasNextPage}
          isFetchingNextPage={searchQuery.isFetchingNextPage}
          fetchNextPage={() => void searchQuery.fetchNextPage()}
          dismissKeyboardOnScroll
        />
      ) : (
        <View className="px-5">
          <Text className="py-2 text-sm text-slate">{t('Search.hint')}</Text>
          <Text accessibilityRole="header" className="pt-4 text-lg font-semibold text-foreground">
            {t('Browse.title')}
          </Text>
          <BrowseLinkButton title={t('Browse.deals')} text={t('Browse.dealsText')} onPress={() => router.push('/deals')} />
          <BrowseLinkButton title={t('Browse.brands')} text={t('Browse.brandsText')} onPress={() => router.push('/brands')} />
          <BrowseLinkButton title={t('Browse.chains')} text={t('Browse.chainsText')} onPress={() => router.push('/chains')} />
        </View>
      )}
    </ScreenShell>
  );
};

export default SearchScreen;
