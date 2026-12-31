import { skipToken, useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { PriceMoves } from '@/components/discovery/discovery';
import { DealsCarousel } from '@/components/carousels/deals-carousel/deals-carousel.component';
import { MyDealsCarousel } from '@/components/carousels/my-deals-carousel/my-deals-carousel.component';
import { NearbyMarkets } from '@/components/home/nearby-markets';
import { SeasonCarousel } from '@/components/carousels/season-carousel/season-carousel.component';
import { DealTileCard } from '@/components/cards/deal-tile-card/deal-tile-card.component';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import {
  useListProductsQuery,
  useProductCategoriesQuery,
  useProductsInfiniteQuery,
} from '@/api/queries/landing/landing.queries';
import { useSpendingQuery } from '@/api/queries/receipts/receipts.queries';
import { AccountButton } from '@/components/buttons/account-button/account-button.component';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { BrowseLinkButton } from '@/components/buttons/browse-link-button/browse-link-button.component';
import { ResultCount } from '@/components/indicators/result-count/result-count.component';
import { FilterChips } from '@/components/inputs/filter-chips/filter-chips.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { FiltersError } from '@/components/indicators/filters-error/filters-error.component';
import { SearchInput } from '@/components/inputs/search-input/search-input.component';
import { ScreenShell } from '@/components/layouts/screen-shell/screen-shell.component';
import { ProductList } from '@/components/lists/product-list/product-list.component';
import { useAuth } from '@/context/auth/useAuth.hook';
import { useLocale } from '@/context/locale/useLocale.hook';
import { useDebounce } from '@/hooks/use-debounce/use-debounce.hook';
import { RECEIPTS_ENABLED } from '@/utils/constants/features.constants';
import { MIN_SEARCH_LENGTH, SEARCH_DEBOUNCE_MS } from '@/utils/constants/search.constants';
import { localName } from '@/utils/helpers/locale-name.helpers';

// Product search across every chain, narrowed by department and then
// subcategory chips (apps/web's /products). A department alone lists its
// products; with nothing typed or picked: promotions, the departments, what's
// in season, the markets nearby, and the other ways to browse.
const SearchScreen = () => {
  const { locale } = useLocale();
  const t = useTranslations();
  const { isAuthenticated } = useAuth();
  const spending = useSpendingQuery(isAuthenticated && RECEIPTS_ENABLED);

  const [search, setSearch] = useState('');
  const [departmentId, setDepartmentId] = useState<string>();
  const [categoryId, setCategoryId] = useState<string>();

  const debounced = useDebounce(search.trim(), SEARCH_DEBOUNCE_MS);
  const q = debounced.length >= MIN_SEARCH_LENGTH ? debounced : '';
  const isListing = q.length > 0 || departmentId !== undefined;

  const recent = useQuery<string[]>({ queryKey: ['recent-products'], queryFn: skipToken, gcTime: Infinity });
  const ids = recent.data ?? [];
  const previous = useListProductsQuery(ids);
  const wide = useProductsInfiniteQuery({}, !isListing);
  const departmentsQuery = useProductCategoriesQuery();
  const subcategoriesQuery = useProductCategoriesQuery(departmentId, departmentId !== undefined);
  const searchQuery = useProductsInfiniteQuery({ q: q || undefined, departmentId, categoryId }, isListing);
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
    <ScreenShell
      headerRight={<AccountButton />}
      title={t('Search.title')}
      edges={['top']}
    >
      <View className="gap-3 pb-2">
        <View className="px-5">
          <SearchInput label={t('Search.label')} value={search} onChange={setSearch} />
        </View>
        {isListing && departmentsQuery.data?.length ? (
          <FilterChips
            label={t('Search.departments')}
            options={chipOptions(departmentsQuery.data)}
            value={departmentId}
            onChange={handleDepartment}
          />
        ) : isListing && departmentsQuery.isError && !searchQuery.isError ? (
          <FiltersError onRetry={() => void departmentsQuery.refetch()} />
        ) : null}
        {departmentId && subcategoriesQuery.data?.length ? (
          <FilterChips
            label={t('Search.subcategories')}
            options={chipOptions(subcategoriesQuery.data)}
            value={categoryId}
            onChange={setCategoryId}
            isSmall
          />
        ) : departmentId && subcategoriesQuery.isError && !searchQuery.isError ? (
          <FiltersError onRetry={() => void subcategoriesQuery.refetch()} />
        ) : null}
        {isListing && searchQuery.isSuccess ? (
          <ResultCount isLoading={searchQuery.isPlaceholderData} text={t('Search.results', { total })} />
        ) : null}
      </View>
      {isListing ? (
        <ProductList
          products={products}
          // the last search found nothing: not yet known of this one
          isLoading={searchQuery.isLoading || (searchQuery.isPlaceholderData && products.length === 0)}
          isError={searchQuery.isError}
          errorText={t('Search.loadError')}
          retry={{ label: t('Search.retry'), onPress: () => void searchQuery.refetch() }}
          isNextPageError={searchQuery.isFetchNextPageError}
          emptyText={q ? t('Search.noResults', { q }) : t('Search.noProducts')}
          hasNextPage={searchQuery.hasNextPage}
          isFetchingNextPage={searchQuery.isFetchingNextPage}
          fetchNextPage={() => void searchQuery.fetchNextPage()}
          dismissKeyboardOnScroll
        />
      ) : (
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="gap-4 px-5 pb-8 pt-2">
          {ids.length && previous.data?.items.length ? (
            <>
              <Text className="text-xl font-semibold text-foreground">{t('Today.recent')}</Text>
              <ScrollView
                horizontal
                className="-mx-5 -mt-3"
                contentContainerClassName="gap-3 px-5"
                showsHorizontalScrollIndicator={false}
              >
                {ids.map((id) => {
                  const item = previous.data.items.find((p) => p.goldProductId === id);
                  return item ? <DealTileCard key={id} deal={item} /> : null;
                })}
              </ScrollView>
            </>
          ) : null}
          {isAuthenticated ? (
            <MyDealsCarousel withReceipts={Boolean(spending.data?.months.length)} fallback={<DealsCarousel />} />
          ) : (
            <DealsCarousel />
          )}
          <Text className="text-xl font-semibold text-foreground">{t('Search.departments')}</Text>
          {departmentsQuery.isLoading ? <ActivityIndicator className="py-6 text-teal" /> : null}
          {departmentsQuery.isError && !departmentsQuery.data ? (
            <View className="gap-2">
              <FormBanner tone="error">{t('Search.departmentsError')}</FormBanner>
              <ActionButton
                label={t('Search.retry')}
                variant="secondary"
                onPress={() => void departmentsQuery.refetch()}
              />
            </View>
          ) : null}
          <View className="flex-row flex-wrap justify-between gap-y-3">
            {departmentsQuery.data?.map((c) => (
              <Pressable
                key={c.id}
                accessibilityRole="button"
                className="w-[48%] flex-row items-center gap-2 rounded-xl bg-surface p-3"
                onPress={() => handleDepartment(c.id)}
              >
                {c.photo ? (
                  <Image
                    source={{ uri: c.photo }}
                    style={{ width: 42, height: 48, borderRadius: 6 }}
                    contentFit="contain"
                  />
                ) : null}
                <View className="flex-1">
                  <Text className="font-semibold text-foreground">
                    {localName(locale, { mk: c.name, en: c.nameEn, sq: c.nameSq })}
                  </Text>
                  <Text className="text-xs text-slate">{c.total}</Text>
                </View>
              </Pressable>
            ))}
          </View>
          {wide.data?.pages[0]?.items.length ? (
            <>
              <Text className="text-xl font-semibold text-foreground">{t('Today.wide')}</Text>
              <ScrollView
                horizontal
                className="-mx-5 -mt-3"
                contentContainerClassName="gap-3 px-5"
                showsHorizontalScrollIndicator={false}
              >
                {wide.data.pages[0].items.slice(0, 8).map((item) => (
                  <DealTileCard key={item.goldProductId} deal={item} />
                ))}
              </ScrollView>
            </>
          ) : null}
          <SeasonCarousel />
          <NearbyMarkets />
          <PriceMoves />
          <Text accessibilityRole="header" className="pt-4 text-lg font-semibold text-foreground">
            {t('Browse.title')}
          </Text>
          <BrowseLinkButton
            title={t('Browse.deals')}
            text={t('Browse.dealsText')}
            onPress={() => router.push('/deals')}
          />
          <BrowseLinkButton
            title={t('Browse.brands')}
            text={t('Browse.brandsText')}
            onPress={() => router.push('/brands')}
          />
          <BrowseLinkButton
            title={t('Browse.chains')}
            text={t('Browse.chainsText')}
            onPress={() => router.push('/chains')}
          />
        </ScrollView>
      )}
    </ScreenShell>
  );
};

export default SearchScreen;
