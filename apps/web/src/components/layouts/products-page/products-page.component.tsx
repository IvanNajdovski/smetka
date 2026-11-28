'use client';

import { useEffect, useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import type { ILandingDepartmentRef } from '@smetka/shared-types';

import { useLandingProductsInfiniteQuery, useProductRowsQuery } from '@/api/queries/landing/landing.queries';
import { useDebounce } from '@/hooks/use-debounce/use-debounce.hook';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { useTrackSearch } from '@/hooks/use-track-search/use-track-search.hook';
import { getPathname, usePathname } from '@/i18n/navigation';
import type { TLocale } from '@/i18n/routing';
import { categoryPath, categorySlug, parseCategoryPath } from '@/utils/helpers/category-path.helpers';

import { Skeleton } from '@smetka/ui';
import { SearchInput } from '@/components/inputs/search-input/search-input.component';
import { ProductCategoryRow } from '@/components/lists/product-category-row/product-category-row.component';
import { ProductGrid } from '@/components/lists/product-grid/product-grid.component';
import { MIN_SEARCH_LENGTH, SEARCH_DEBOUNCE_MS } from '@/components/lists/compare-product-list/compare-product-list.constants';
import { FilterChipRow } from '@/components/navigation/filter-chip-row/filter-chip-row.component';

import type { IProductsPageProps } from './products-page.types';

// /products and /categories/<department>[/<subcategory>]: department chips
// and a search over every product. "All" shows each department as a row of
// its most widely sold products; a department turns the rows into its
// subcategories (with a second chip row for them); a subcategory, or a
// search, shows the full compare grid for it, a page at a time. The picked
// department and subcategory live in the URL: a chip pushes the category's
// address without a server round trip (the search stays), and Back undoes it
export const ProductsPage = ({ initialRows, initialDepartmentRows, initialGrid }: IProductsPageProps) => {
  const t = useTranslations('ProductsPage');
  const localName = useLocalName();
  const locale = useLocale() as TLocale;
  const pathname = usePathname();
  const [search, setSearch] = useState('');
  const debounced = useDebounce(search.trim(), SEARCH_DEBOUNCE_MS);
  const q = debounced.length >= MIN_SEARCH_LENGTH ? debounced : undefined;

  const { departmentSlug, subcategorySlug } = parseCategoryPath(pathname);
  const departments = useProductRowsQuery(undefined, initialRows);
  const department = departmentSlug
    ? departments.data?.rows.find((r) => categorySlug(r.category) === departmentSlug)?.category
    : undefined;
  const departmentId = department?.id;
  const subcategories = useProductRowsQuery(departmentId, initialDepartmentRows, Boolean(departmentId));
  // the subcategory chips (and the slug lookup) only once that department's rows are in
  const subcategoryRows = departmentId && subcategories.data?.department?.id === departmentId ? subcategories.data.rows : [];
  const subcategoryRow = subcategorySlug ? subcategoryRows.find((r) => categorySlug(r.category) === subcategorySlug) : undefined;
  const categoryId = subcategoryRow?.category.id;
  const showGrid = Boolean(q || categoryId);

  const list = useLandingProductsInfiniteQuery({
    departmentId,
    categoryId,
    q,
    enabled: showGrid,
    initialPage: !q && categoryId && initialGrid?.categoryId === categoryId ? initialGrid.page : undefined,
  });

  const rowsQuery = departmentId ? subcategories : departments;
  const rows = rowsQuery.data?.rows ?? [];
  const products = useMemo(() => (list.data?.pages ?? []).flatMap((p) => p.items), [list.data]);
  const toOption = (r: { category: ILandingDepartmentRef; total: number }) => ({
    id: r.category.id,
    label: localName({ mk: r.category.name, en: r.category.nameEn, sq: r.category.nameSq }),
    count: r.total,
  });
  const departmentOptions = (departments.data?.rows ?? []).map(toOption);
  const subcategoryOptions = subcategoryRows.map(toOption);

  // the heading: the open category's name and count, else the page's
  const current = subcategoryRow ?? departments.data?.rows.find((r) => r.category.id === departmentId);
  const heading = current ? localName({ mk: current.category.name, en: current.category.nameEn, sq: current.category.nameSq }) : t('title');

  const href = (dept?: ILandingDepartmentRef, sub?: ILandingDepartmentRef) =>
    getPathname({ locale, href: categoryPath(dept, sub) });
  const go = (path: string) => window.history.pushState(null, '', path);
  const departmentById = (id: string) => departments.data?.rows.find((r) => r.category.id === id)?.category;
  const subcategoryById = (id: string) => subcategoryRows.find((r) => r.category.id === id)?.category;

  const pickDepartment = (id: string | undefined) => go(href(id ? departmentById(id) : undefined));
  const pickCategory = (id: string | undefined) => go(href(department, id ? subcategoryById(id) : undefined));
  // "View all" on a row: a department row opens the department, a
  // subcategory row its grid
  const viewAll = (id: string) => (departmentId ? pickCategory(id) : pickDepartment(id));
  const rowHref = (category: ILandingDepartmentRef) => (departmentId ? href(department, category) : href(category));

  useTrackSearch(q, 'products', list.data?.pages[0]?.total, !list.isFetching && !list.isPlaceholderData);
  // a chip changes the address without a server render, so the tab title follows here
  const documentTitle = current ? t('categoryMetaTitle', { name: heading }) : t('metaTitle');
  useEffect(() => {
    document.title = documentTitle;
  }, [documentTitle]);

  return (
    <section className="mx-auto w-full max-w-6xl px-4 pt-8 pb-16 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight">{heading}</h1>
      <p className="mt-1 text-slate">{current ? t('categorySubtitle', { count: current.total }) : t('subtitle')}</p>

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
          onChange={pickCategory}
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
              <ProductCategoryRow key={row.category.id} row={row} href={rowHref(row.category)} onViewAll={viewAll} />
            ))}
          </div>
        ) : (
          <p className="text-slate">{t('empty')}</p>
        )}
      </div>
    </section>
  );
};
