import { CollectionSlugEnum } from '@smetka/shared-types';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { useCollectionPageQuery, useProductsInfiniteQuery } from '@/api/queries/landing/landing.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { ScreenLoader } from '@/components/indicators/screen-loader/screen-loader.component';
import { FilterChips } from '@/components/inputs/filter-chips/filter-chips.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { SearchInput } from '@/components/inputs/search-input/search-input.component';
import { ProductList } from '@/components/lists/product-list/product-list.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { useDebounce } from '@/hooks/use-debounce/use-debounce.hook';
import { MIN_SEARCH_LENGTH, SEARCH_DEBOUNCE_MS } from '@/utils/constants/search.constants';
import { formatLongDay } from '@/utils/helpers/format.helpers';
import { localName } from '@/utils/helpers/locale-name.helpers';

// A seasonal collection (apps/web's /collections/<slug>): its season and
// what it holds, the others in season, then its products with a search and
// department chips. Out of season it still opens, and says when it's back
const CollectionScreen = () => {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { locale } = useLocale();
  const t = useTranslations('Collections');
  const collectionQuery = useCollectionPageQuery(slug);

  const [search, setSearch] = useState('');
  const [departmentId, setDepartmentId] = useState<string>();
  const debounced = useDebounce(search.trim(), SEARCH_DEBOUNCE_MS);
  const q = debounced.length >= MIN_SEARCH_LENGTH ? debounced : undefined;

  const productsQuery = useProductsInfiniteQuery({ collection: slug, departmentId, q });
  const products = useMemo(() => productsQuery.data?.pages.flatMap((page) => page.items) ?? [], [productsQuery.data]);
  const total = productsQuery.isPlaceholderData ? undefined : productsQuery.data?.pages[0]?.total;

  const page = collectionQuery.data;

  if (collectionQuery.isLoading) return <ScreenLoader />;

  if (!page) {
    return (
      <View className="flex-1 gap-3 bg-background px-5 py-6">
        <FormBanner tone="error">{t('loadError')}</FormBanner>
        <ActionButton label={t('retry')} variant="secondary" onPress={() => void collectionQuery.refetch()} />
      </View>
    );
  }

  const { collection, departments, related } = page;
  const seasonLine = collection.active
    ? [
        collection.season ? localName(locale, collection.season) : undefined,
        collection.endsOn ? t('until', { day: formatLongDay(collection.endsOn, locale) }) : undefined,
      ]
        .filter(Boolean)
        .join(' · ')
    : undefined;

  return (
    <SafeAreaView edges={['bottom']} className="flex-1 bg-background">
      <ProductList
        products={products}
        isLoading={productsQuery.isLoading}
        isError={productsQuery.isError}
        errorText={t('loadError')}
        retry={{ label: t('retry'), onPress: () => void productsQuery.refetch() }}
        emptyText={q ? t('noMatch', { q }) : t('empty')}
        hasNextPage={productsQuery.hasNextPage}
        isFetchingNextPage={productsQuery.isFetchingNextPage}
        fetchNextPage={() => void productsQuery.fetchNextPage()}
        isNextPageError={productsQuery.isFetchNextPageError}
        dismissKeyboardOnScroll
        header={
          <View className="gap-4 pb-1 pt-4">
            <View className="gap-1 px-5">
              <Text accessibilityRole="header" className="text-2xl font-semibold text-foreground">
                {localName(locale, collection.name)}
              </Text>
              {seasonLine ? <Text className="text-sm font-medium text-teal">{seasonLine}</Text> : null}
              <Text className="text-base text-ink-2">{localName(locale, collection.description)}</Text>
              {collection.slug === CollectionSlugEnum.Posno ? (
                <Text className="text-sm text-slate">{t('dietNote')}</Text>
              ) : null}
              {!collection.active && collection.startsOn ? (
                <Text className="text-sm text-slate">
                  {t('offSeason', { day: formatLongDay(collection.startsOn, locale) })}
                </Text>
              ) : null}
            </View>
            {related.length > 0 ? (
              <View className="gap-2">
                <Text className="px-5 text-sm font-medium text-foreground">{t('related')}</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-4 px-5">
                  {related.map((r) => (
                    <Pressable
                      key={r.slug}
                      accessibilityRole="link"
                      hitSlop={8}
                      onPress={() => router.push({ pathname: '/collections/[slug]', params: { slug: r.slug } })}
                      className="active:opacity-70"
                    >
                      <Text className="text-sm font-medium text-teal">{localName(locale, r.name)} →</Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            ) : null}
            <View className="px-5">
              <SearchInput label={t('searchLabel')} value={search} onChange={setSearch} />
            </View>
            {departments.length > 1 ? (
              <FilterChips
                label={t('departmentsLabel')}
                value={departmentId}
                onChange={setDepartmentId}
                options={[
                  { label: t('all') },
                  ...departments.map((d) => ({
                    value: d.id,
                    label: localName(locale, { mk: d.name, en: d.nameEn, sq: d.nameSq }),
                  })),
                ]}
              />
            ) : null}
            {total !== undefined ? <Text className="px-5 text-sm text-slate">{t('products', { count: total })}</Text> : null}
          </View>
        }
      />
    </SafeAreaView>
  );
};

export default CollectionScreen;
