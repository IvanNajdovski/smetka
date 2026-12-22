import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { useDealsInfiniteQuery, useDealsQuery } from '@/api/queries/landing/landing.queries';
import { FiltersError } from '@/components/indicators/filters-error/filters-error.component';
import { FilterChips } from '@/components/inputs/filter-chips/filter-chips.component';
import { ProductList } from '@/components/lists/product-list/product-list.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { localName } from '@/utils/helpers/locale-name.helpers';

// Today's promotions at every chain, each at the chain where it's
// cheapest; departments as chips
const DealsScreen = () => {
  const { locale } = useLocale();
  const t = useTranslations('Deals');
  const ts = useTranslations('Search');
  const dealsQuery = useDealsQuery();

  const [departmentId, setDepartmentId] = useState<string>();

  const pagesQuery = useDealsInfiniteQuery(departmentId);
  const deals = useMemo(() => pagesQuery.data?.pages.flatMap((page) => page.items) ?? [], [pagesQuery.data]);
  const departments = dealsQuery.data?.departments ?? [];
  const total = pagesQuery.data?.pages[0]?.total;

  return (
    <SafeAreaView edges={['bottom']} className="flex-1 bg-background">
      <ProductList
        products={deals}
        isLoading={pagesQuery.isLoading}
        isError={pagesQuery.isError}
        errorText={t('loadError')}
        retry={{ label: ts('retry'), onPress: () => void pagesQuery.refetch() }}
        isNextPageError={pagesQuery.isFetchNextPageError}
        emptyText={t('empty.promotions')}
        hasNextPage={pagesQuery.hasNextPage}
        isFetchingNextPage={pagesQuery.isFetchingNextPage}
        fetchNextPage={() => void pagesQuery.fetchNextPage()}
        header={
          <View className="gap-3 pb-1 pt-4">
            {departments.length > 0 ? (
              <FilterChips
                label={t('filterLabel')}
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
            ) : dealsQuery.isError && !pagesQuery.isError ? (
              <FiltersError onRetry={() => void dealsQuery.refetch()} />
            ) : null}
            {total !== undefined ? <Text className="px-5 text-sm text-slate">{t('count', { count: total })}</Text> : null}
          </View>
        }
      />
    </SafeAreaView>
  );
};

export default DealsScreen;
