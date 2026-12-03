import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useProductCategoriesQuery, useProductsInfiniteQuery } from '@/api/queries/landing/landing.queries';
import { BrowseLinkButton } from '@/components/buttons/browse-link-button/browse-link-button.component';
import { FilterChips } from '@/components/inputs/filter-chips/filter-chips.component';
import { SearchInput } from '@/components/inputs/search-input/search-input.component';
import { ScreenShell } from '@/components/layouts/screen-shell/screen-shell.component';
import { ProductList } from '@/components/lists/product-list/product-list.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { useDebounce } from '@/hooks/use-debounce/use-debounce.hook';
import { MIN_SEARCH_LENGTH, SEARCH_DEBOUNCE_MS } from '@/utils/constants/search.constants';
import { localName } from '@/utils/helpers/locale-name.helpers';

// Product search across every chain, narrowed by department and then
// subcategory chips (apps/web's /products). A department alone lists its
// products; with nothing typed or picked, the ways to browse: promotions,
// brands, chains.
const SearchScreen = () => {
  const { locale } = useLocale();
  const t = useTranslations();

  const [search, setSearch] = useState('');
  const [departmentId, setDepartmentId] = useState<string>();
  const [categoryId, setCategoryId] = useState<string>();

  const debounced = useDebounce(search.trim(), SEARCH_DEBOUNCE_MS);
  const q = debounced.length >= MIN_SEARCH_LENGTH ? debounced : '';
  const isListing = q.length > 0 || departmentId !== undefined;

  const departmentsQuery = useProductCategoriesQuery();
  const subcategoriesQuery = useProductCategoriesQuery(departmentId, departmentId !== undefined);
  const searchQuery = useProductsInfiniteQuery(
    { q: q || undefined, departmentId, categoryId },
    isListing,
  );
  const products = useMemo(() => searchQuery.data?.pages.flatMap((page) => page.items) ?? [], [searchQuery.data]);
  const total = searchQuery.data?.pages[0]?.total ?? 0;

  const chipOptions = (categories: { id: string; name: string; nameEn?: string; nameSq?: string }[] = []) => [
    { label: t('Search.all') },
    ...categories.map((c) => ({ value: c.id, label: localName(locale, { mk: c.name, en: c.nameEn, sq: c.nameSq }) })),
  ];

  const handleDepartment = (id?: string) => {
    setDepartmentId(id);
    setCategoryId(undefined);
  };

  return (
    <ScreenShell title={t('Search.title')} edges={['top']}>
      <View className="gap-3 pb-2">
        <View className="px-5">
          <SearchInput label={t('Search.label')} value={search} onChange={setSearch} />
        </View>
        {departmentsQuery.data?.length ? (
          <FilterChips
            label={t('Search.departments')}
            options={chipOptions(departmentsQuery.data)}
            value={departmentId}
            onChange={handleDepartment}
          />
        ) : null}
        {departmentId && subcategoriesQuery.data?.length ? (
          <FilterChips
            label={t('Search.subcategories')}
            options={chipOptions(subcategoriesQuery.data)}
            value={categoryId}
            onChange={setCategoryId}
            isSmall
          />
        ) : null}
        {isListing && !searchQuery.isLoading && !searchQuery.isError ? (
          <Text className="px-5 text-sm text-slate">{t('Search.results', { total })}</Text>
        ) : null}
      </View>
      {isListing ? (
        <ProductList
          products={products}
          isLoading={searchQuery.isLoading}
          isError={searchQuery.isError}
          errorText={t('Search.loadError')}
          emptyText={q ? t('Search.noResults', { q }) : t('Search.noProducts')}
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
