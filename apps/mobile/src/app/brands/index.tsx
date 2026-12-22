import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Keyboard, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { useBrandDirectoryInfiniteQuery } from '@/api/queries/landing/landing.queries';
import { BrandRowCard } from '@/components/cards/brand-row-card/brand-row-card.component';
import { RowSkeleton } from '@/components/indicators/row-skeleton/row-skeleton.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { SearchInput } from '@/components/inputs/search-input/search-input.component';
import { useDebounce } from '@/hooks/use-debounce/use-debounce.hook';
import { SEARCH_DEBOUNCE_MS } from '@/utils/constants/search.constants';

// Every brand with products, the most products first, with a name search
const BrandsScreen = () => {
  const t = useTranslations('BrandDirectory');

  const [search, setSearch] = useState('');

  const q = useDebounce(search.trim(), SEARCH_DEBOUNCE_MS);
  const brandsQuery = useBrandDirectoryInfiniteQuery(q);
  const brands = useMemo(() => brandsQuery.data?.pages.flatMap((page) => page.items) ?? [], [brandsQuery.data]);
  // while a search is refined the last rows stay up, but not their count
  const total = brandsQuery.isPlaceholderData ? undefined : brandsQuery.data?.pages[0]?.total;

  const handleEndReached = () => {
    if (brandsQuery.hasNextPage && !brandsQuery.isFetchingNextPage) void brandsQuery.fetchNextPage();
  };

  return (
    <SafeAreaView edges={['bottom']} className="flex-1 bg-background">
      <View className="gap-2 px-5 pb-2 pt-4">
        <SearchInput label={t('searchLabel')} value={search} onChange={setSearch} />
        {total !== undefined ? <Text className="text-sm text-slate">{t('count', { count: total })}</Text> : null}
      </View>
      <FlatList
        data={brands}
        keyExtractor={(brand) => brand.id}
        renderItem={({ item }) => <BrandRowCard brand={item} />}
        contentContainerClassName="flex-grow px-5 pb-6"
        keyboardShouldPersistTaps="handled"
        onScrollBeginDrag={Keyboard.dismiss}
        onEndReached={handleEndReached}
        onEndReachedThreshold={0.5}
        ListFooterComponent={
          brandsQuery.isFetchingNextPage ? <ActivityIndicator className="py-6 text-teal" /> : null
        }
        ListEmptyComponent={
          brandsQuery.isError ? (
            <FormBanner tone="error">{t('unavailable')}</FormBanner>
          ) : brandsQuery.isLoading ? (
            <RowSkeleton photoSize={48} />
          ) : (
            <Text className="py-6 text-base text-slate">{q ? t('noMatch', { q }) : t('empty')}</Text>
          )
        }
      />
    </SafeAreaView>
  );
};

export default BrandsScreen;
