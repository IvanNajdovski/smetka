import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Keyboard, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useProductSearchInfiniteQuery } from '@/api/queries/landing/landing.queries';
import { ProductRowCard } from '@/components/cards/product-row-card/product-row-card.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { SearchInput } from '@/components/inputs/search-input/search-input.component';
import { ScreenShell } from '@/components/layouts/screen-shell/screen-shell.component';
import { useDebounce } from '@/hooks/use-debounce/use-debounce.hook';
import { MIN_SEARCH_LENGTH, SEARCH_DEBOUNCE_MS } from '@/utils/constants/search.constants';

// Product search across every chain. Browsing by department, brand and
// chain, and today's deals, come in step 3b of docs/tasks/mobile-app.md.
const SearchScreen = () => {
  const t = useTranslations('Search');

  const [search, setSearch] = useState('');

  const debounced = useDebounce(search.trim(), SEARCH_DEBOUNCE_MS);
  const q = debounced.length >= MIN_SEARCH_LENGTH ? debounced : '';
  const searchQuery = useProductSearchInfiniteQuery(q);
  const products = useMemo(() => searchQuery.data?.pages.flatMap((page) => page.items) ?? [], [searchQuery.data]);
  const total = searchQuery.data?.pages[0]?.total ?? 0;

  const handleEndReached = () => {
    if (searchQuery.hasNextPage && !searchQuery.isFetchingNextPage) void searchQuery.fetchNextPage();
  };

  return (
    <ScreenShell title={t('title')} edges={['top']}>
      <View className="gap-2 px-5 pb-2">
        <SearchInput label={t('label')} value={search} onChange={setSearch} />
        {q && !searchQuery.isLoading && !searchQuery.isError ? (
          <Text className="text-sm text-slate">{t('results', { total })}</Text>
        ) : null}
      </View>
      {searchQuery.isError ? (
        <View className="px-5">
          <FormBanner tone="error">{t('loadError')}</FormBanner>
        </View>
      ) : null}
      <FlatList
        data={q ? products : []}
        keyExtractor={(product) => product.goldProductId}
        renderItem={({ item }) => <ProductRowCard product={item} />}
        contentContainerClassName="flex-grow px-5 pb-6"
        keyboardShouldPersistTaps="handled"
        onScrollBeginDrag={Keyboard.dismiss}
        onEndReached={handleEndReached}
        onEndReachedThreshold={0.5}
        ListFooterComponent={
          searchQuery.isFetchingNextPage || (q && searchQuery.isLoading) ? (
            <ActivityIndicator className="py-6 text-teal" />
          ) : null
        }
        ListEmptyComponent={
          !q ? (
            <Text className="py-6 text-base text-slate">{t('hint')}</Text>
          ) : !searchQuery.isLoading && !searchQuery.isError ? (
            <Text className="py-6 text-base text-slate">{t('noResults', { q })}</Text>
          ) : null
        }
      />
    </ScreenShell>
  );
};

export default SearchScreen;
