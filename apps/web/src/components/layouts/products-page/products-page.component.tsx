'use client';

import { Suspense, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ArrowLeftIcon } from '@heroicons/react/16/solid';
import type { ILandingDepartmentRef } from '@smetka/shared-types';

import { useLandingProductsInfiniteQuery, useProductRowsQuery, useProductSearchRowsQuery } from '@/api/queries/landing/landing.queries';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { useTrackSearch } from '@/hooks/use-track-search/use-track-search.hook';
import { getPathname, usePathname } from '@/i18n/navigation';
import type { TLocale } from '@/i18n/routing';
import { categoryPath, categorySlug, parseCategoryPath } from '@/utils/helpers/category-path.helpers';


import { DebouncedSearchInput } from '@/components/inputs/debounced-search-input/debounced-search-input.component';
import { ProductListSkeleton } from '@/components/indicators/product-list-skeleton/product-list-skeleton.component';
import { ProductListSkeletonVariantEnum } from '@/components/indicators/product-list-skeleton/product-list-skeleton.constants';
import { ProductsLoadFailed } from '@/components/indicators/products-load-failed/products-load-failed.component';
import { ProductCategoryRows } from '@/components/lists/product-category-rows/product-category-rows.component';
import { ProductGrid } from '@/components/lists/product-grid/product-grid.component';
import { MIN_SEARCH_LENGTH, SEARCH_DEBOUNCE_MS } from '@/components/lists/compare-product-list/compare-product-list.constants';
import { FilterChipRow } from '@/components/navigation/filter-chip-row/filter-chip-row.component';
import { UrlQuerySync } from '@/components/navigation/url-query-sync/url-query-sync.component';
import { ViewModeToggle } from '@/components/navigation/view-mode-toggle/view-mode-toggle.component';
import { ProductViewModeEnum } from '@/components/navigation/view-mode-toggle/view-mode-toggle.constants';

import type { IProductsPageProps } from './products-page.types';

// /products and /categories/<department>[/<subcategory>]: department chips
// and a search over every product. "All" shows each department as a row of
// its most widely sold products; a department turns the rows into its
// subcategories (with a second chip row for them); a subcategory shows the
// full compare grid for it, a page at a time. A search opens in the grid
// ("All") until the toggle is used; "By category" then keeps only the rows
// with a match. The picked
// department and subcategory live in the URL: a chip pushes the category's
// address without a server round trip (the search stays), and Back undoes it.
// "All" (the view toggle) skips the rows: every product of the picked
// department or subcategory in the compare grid, the chips as filters
export const ProductsPage = ({ initialRows, initialDepartmentRows, initialGrid }: IProductsPageProps) => {
  const t = useTranslations('ProductsPage');
  const localName = useLocalName();
  const locale = useLocale() as TLocale;
  const pathname = usePathname();
  const [debounced, setDebounced] = useState('');
  // the search is kept in the address (?q=…), so the header's search can
  // land here and a search can be shared. A ?q= that changes from outside
  // (the header, Back) resets the box; the box's own changes only rewrite
  // the address.
  // `change` remounts the box on every outside change, one to the same text
  // as the last included (typed since, then Back to no search)
  const [urlQ, setUrlQ] = useState({ value: '', change: 0 });
  const debouncedRef = useRef(debounced);
  useEffect(() => {
    debouncedRef.current = debounced;
  }, [debounced]);
  const isUrlRead = useRef(false);
  const onUrlQ = useCallback((value: string) => {
    isUrlRead.current = true;
    if (value === debouncedRef.current) return;
    setUrlQ((prev) => ({ value, change: prev.change + 1 }));
    setDebounced(value);
  }, []);
  useEffect(() => {
    if (!isUrlRead.current) return;
    const url = new URL(window.location.href);
    if ((url.searchParams.get('q') ?? '') === debounced) return;
    if (debounced) url.searchParams.set('q', debounced);
    else url.searchParams.delete('q');
    // null, not history.state: Next ignores a write that carries its own state,
    // and Back would then leave the old search in the box
    window.history.replaceState(null, '', url);
  }, [debounced]);
  const q = debounced.length >= MIN_SEARCH_LENGTH ? debounced : undefined;
  // until the toggle is used: a search in one grid, everything else by category
  const [pickedView, setView] = useState<ProductViewModeEnum | undefined>();
  const view = pickedView ?? (q ? ProductViewModeEnum.All : ProductViewModeEnum.Categories);
  // the toggle flips at once; the heavier list catches up
  const shownView = useDeferredValue(view);
  // until the new view has rendered, its placeholder instead of the old one
  const isSwitching = view !== shownView;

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
  const showGrid = Boolean(categoryId) || shownView === ProductViewModeEnum.All;
  // what to fetch follows the toggle itself, not the deferred view, or a
  // search would also ask for the rows it's about to leave
  const fetchGrid = Boolean(categoryId) || view === ProductViewModeEnum.All;


  const list = useLandingProductsInfiniteQuery({
    departmentId,
    categoryId,
    q,
    enabled: fetchGrid,
    initialPage: !q && categoryId && initialGrid?.categoryId === categoryId ? initialGrid.page : undefined,
  });

  // a search has its own rows (only its matches); the chips keep every category
  const searchRows = useProductSearchRowsQuery(q, departmentId, !fetchGrid);
  const rowsQuery = q ? searchRows : departmentId ? subcategories : departments;
  const rows = rowsQuery.data?.rows ?? [];
  const products = useMemo(() => (list.data?.pages ?? []).flatMap((p) => p.items), [list.data]);
  const toOption = (r: { category: ILandingDepartmentRef; total: number }) => ({
    id: r.category.id,
    label: localName({ mk: r.category.name, en: r.category.nameEn, sq: r.category.nameSq }),
    // a department's whole total, not the search's matches
    count: q ? undefined : r.total,
  });
  const departmentOptions = (departments.data?.rows ?? []).map(toOption);
  const subcategoryOptions = subcategoryRows.map(toOption);

  // the heading: the open category's name and count, else the page's
  const current = subcategoryRow ?? departments.data?.rows.find((r) => r.category.id === departmentId);
  const heading = current ? localName({ mk: current.category.name, en: current.category.nameEn, sq: current.category.nameSq }) : t('title');

  const href = (dept?: ILandingDepartmentRef, sub?: ILandingDepartmentRef) =>
    getPathname({ locale, href: categoryPath(dept, sub) });
  // the search goes along: an address without ?q= would clear it (UrlQuerySync)
  const withSearch = (path: string) => (debounced ? `${path}?${new URLSearchParams({ q: debounced })}` : path);
  const go = (path: string) => window.history.pushState(null, '', withSearch(path));
  const departmentById = (id: string) => departments.data?.rows.find((r) => r.category.id === id)?.category;
  const subcategoryById = (id: string) => subcategoryRows.find((r) => r.category.id === id)?.category;

  const pickDepartment = (id: string | undefined) => go(href(id ? departmentById(id) : undefined));
  const pickCategory = (id: string | undefined) => go(href(department, id ? subcategoryById(id) : undefined));
  // "View all" on a row: a department row opens the department, a
  // subcategory row its grid
  // with a department row's subcategory chip picked, "View all" opens that subcategory
  const viewAll = (category: ILandingDepartmentRef, sub?: ILandingDepartmentRef) =>
    departmentId ? pickCategory(category.id) : sub ? go(href(category, sub)) : pickDepartment(category.id);
  const rowHref = (category: ILandingDepartmentRef, sub?: ILandingDepartmentRef) =>
    withSearch(departmentId ? href(department, category) : href(category, sub));

  // a new view starts from the top: the department (and subcategory) picked
  // in the other one is dropped, so its chips don't linger
  const switchView = (mode: ProductViewModeEnum) => {
    setView(mode);
    if (departmentId) pickDepartment(undefined);
  };

  const results = fetchGrid ? list.data?.pages[0]?.total : rows.reduce((sum, r) => sum + r.total, 0);
  const searchQuery = fetchGrid ? list : searchRows;
  useTrackSearch(q, 'products', results, searchQuery.isSuccess && !searchQuery.isFetching && !searchQuery.isPlaceholderData);
  // a chip changes the address without a server render, so the tab title follows here
  const documentTitle = current ? t('categoryMetaTitle', { name: heading }) : t('metaTitle');
  useEffect(() => {
    document.title = documentTitle;
  }, [documentTitle]);

  return (
    <section className="mx-auto w-full max-w-6xl px-4 pt-8 pb-16 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight">{heading}</h1>
      <p className="mt-1 text-slate">{current ? t('categorySubtitle', { count: current.total }) : t('subtitle')}</p>

      <div className="mt-6 flex items-center gap-3">
        <Suspense fallback={null}>
          <UrlQuerySync param="q" onChange={onUrlQ} />
        </Suspense>
        <DebouncedSearchInput key={urlQ.change} initialValue={urlQ.value} onSearch={setDebounced} delayMs={SEARCH_DEBOUNCE_MS} label={t('searchLabel')} placeholder={t('searchPlaceholder')} className="min-w-0 max-w-md flex-1" />
        <ViewModeToggle value={view} onChange={switchView} />
      </div>

      {/* "All": the department chips filter the grid; "By
          category": the rows are the departments, so only an opened one gets
          chips (its subcategories) and a way back */}
      {view === ProductViewModeEnum.All && departmentOptions.length ? (
        <FilterChipRow label={t('departmentsLabel')} allLabel={t('all')} options={departmentOptions} value={departmentId} onChange={pickDepartment} className="mt-4" />
      ) : null}
      {view === ProductViewModeEnum.Categories && departmentId ? (
        <button
          type="button"
          onClick={() => pickDepartment(undefined)}
          className="mt-3 inline-flex self-start items-center gap-1 py-1 text-sm font-medium text-teal hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
        >
          <ArrowLeftIcon aria-hidden className="size-4" />
          {t('allDepartments')}
        </button>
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
        {isSwitching ? (
          <ProductListSkeleton
            variant={view === ProductViewModeEnum.All ? ProductListSkeletonVariantEnum.Grid : ProductListSkeletonVariantEnum.Rows}
            withChips={!departmentId}
          />
        ) : showGrid ? (
          <ProductGrid
            products={products}
            label={t('gridLabel')}
            isLoading={list.isLoading}
            isError={list.isError}
            isLoadMoreError={list.isFetchNextPageError}
            onRetry={() => void list.refetch()}
            isStale={list.isPlaceholderData}
            total={list.data?.pages[0]?.total ?? 0}
            hasNextPage={list.hasNextPage}
            isFetchingNextPage={list.isFetchingNextPage}
            onLoadMore={() => list.fetchNextPage()}
            emptyText={q ? t('noMatch', { q }) : t('empty')}
            currentCategoryId={categoryId}
          />
        ) : rowsQuery.isError && !rows.length ? (
          <ProductsLoadFailed onRetry={() => void rowsQuery.refetch()} />
        ) : (
          <ProductCategoryRows
            rows={rows}
            isLoading={rowsQuery.isLoading}
            withChips={!departmentId}
            isStale={rowsQuery.isPlaceholderData}
            q={q}
            emptyText={q ? t('noMatch', { q }) : t('empty')}
            hrefOf={rowHref}
            onViewAll={viewAll}
          />
        )}
      </div>
    </section>
  );
};
