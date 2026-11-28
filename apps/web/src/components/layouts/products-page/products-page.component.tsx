'use client';

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';

import { useLandingProductsInfiniteQuery, useProductRowsQuery } from '@/api/queries/landing/landing.queries';
import { useDebounce } from '@/hooks/use-debounce/use-debounce.hook';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { useTrackSearch } from '@/hooks/use-track-search/use-track-search.hook';

import { Skeleton } from '@smetka/ui';
import { SearchInput } from '@/components/inputs/search-input/search-input.component';
import { ProductCategoryRow } from '@/components/lists/product-category-row/product-category-row.component';
import { ProductGrid } from '@/components/lists/product-grid/product-grid.component';
import { MIN_SEARCH_LENGTH, SEARCH_DEBOUNCE_MS } from '@/components/lists/compare-product-list/compare-product-list.constants';
import { FilterChipRow } from '@/components/navigation/filter-chip-row/filter-chip-row.component';

import type { IProductsPageProps } from './products-page.types';

// /products: department chips and a search over every product. "All"
// shows each department as a row of its most widely sold products; a
// department chip turns the rows into its subcategories (with a second
// chip row for them); a subcategory, or a search, shows the full compare
// grid for it, a page at a time
export const ProductsPage = ({ initialRows }: IProductsPageProps) => {
  const t = useTranslations('ProductsPage');
  const localName = useLocalName();
  const [search, setSearch] = useState('');
  const [departmentId, setDepartmentId] = useState<string | undefined>();
  const [categoryId, setCategoryId] = useState<string | undefined>();
  const debounced = useDebounce(search.trim(), SEARCH_DEBOUNCE_MS);
  const q = debounced.length >= MIN_SEARCH_LENGTH ? debounced : undefined;
  const showGrid = Boolean(q || categoryId);

  const departments = useProductRowsQuery(undefined, initialRows);
  const subcategories = useProductRowsQuery(departmentId, undefined, Boolean(departmentId));
  const list = useLandingProductsInfiniteQuery({ departmentId, categoryId, q, enabled: showGrid });

  const rowsQuery = departmentId ? subcategories : departments;
  const rows = rowsQuery.data?.rows ?? [];
  const products = useMemo(() => (list.data?.pages ?? []).flatMap((p) => p.items), [list.data]);
  const departmentOptions = useMemo(
    () =>
      (departments.data?.rows ?? []).map((r) => ({
        id: r.category.id,
        label: localName({ mk: r.category.name, en: r.category.nameEn, sq: r.category.nameSq }),
        count: r.total,
      })),
    [departments.data, localName],
  );
  // the subcategory chips only once that department's rows are in
  const subcategoryOptions = useMemo(
    () =>
      departmentId && subcategories.data?.department?.id === departmentId
        ? subcategories.data.rows.map((r) => ({
            id: r.category.id,
            label: localName({ mk: r.category.name, en: r.category.nameEn, sq: r.category.nameSq }),
            count: r.total,
          }))
        : [],
    [departmentId, subcategories.data, localName],
  );

  useTrackSearch(q, 'products', list.data?.pages[0]?.total, !list.isFetching && !list.isPlaceholderData);

  const pickDepartment = (id: string | undefined) => {
    setDepartmentId(id);
    setCategoryId(undefined);
  };
  // "View all" on a row: a department row opens the department, a
  // subcategory row its grid
  const viewAll = (id: string) => (departmentId ? setCategoryId(id) : pickDepartment(id));

  return (
    <section className="mx-auto w-full max-w-6xl px-4 pt-8 pb-16 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight">{t('title')}</h1>
      <p className="mt-1 text-slate">{t('subtitle')}</p>

      <SearchInput value={search} onChange={setSearch} label={t('searchLabel')} placeholder={t('searchPlaceholder')} className="mt-6 max-w-md" />

      {departmentOptions.length ? (
        <FilterChipRow label={t('departmentsLabel')} allLabel={t('all')} options={departmentOptions} value={departmentId} onChange={pickDepartment} className="mt-4" />
      ) : null}
      {subcategoryOptions.length > 1 ? (
        <FilterChipRow
          label={t('subcategoriesLabel')}
          allLabel={t('allInDepartment')}
          options={subcategoryOptions}
          value={categoryId}
          onChange={setCategoryId}
          className="mt-2"
        />
      ) : null}

      <div className="mt-8">
        {showGrid ? (
          <ProductGrid
            products={products}
            label={t('gridLabel')}
            isLoading={list.isLoading}
            isError={list.isError}
            isStale={list.isPlaceholderData}
            total={list.data?.pages[0]?.total ?? 0}
            hasNextPage={list.hasNextPage}
            isFetchingNextPage={list.isFetchingNextPage}
            onLoadMore={() => list.fetchNextPage()}
            emptyText={q ? t('noMatch', { q }) : t('empty')}
          />
        ) : rowsQuery.isLoading ? (
          <div aria-busy="true" className="flex flex-col gap-10">
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} className="h-96 rounded-card" />
            ))}
          </div>
        ) : rowsQuery.isError && !rows.length ? (
          <p className="text-slate">{t('unavailable')}</p>
        ) : rows.length ? (
          <div className={`flex flex-col gap-12 ${rowsQuery.isPlaceholderData ? 'opacity-60' : ''}`}>
            {rows.map((row) => (
              <ProductCategoryRow key={row.category.id} row={row} onViewAll={viewAll} />
            ))}
          </div>
        ) : (
          <p className="text-slate">{t('empty')}</p>
        )}
      </div>
    </section>
  );
};
