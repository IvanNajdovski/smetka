'use client';

import { useDeferredValue, useEffect, useState } from 'react';
import { useMutationState } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { ArrowLeftIcon } from '@heroicons/react/16/solid';

import { Link } from '@/i18n/navigation';
import {
  useToggleFollowMutation,
  useWatchlistProductRowsQuery,
  WATCHLIST_TOGGLE_KEY,
} from '@/api/queries/watchlist/watchlist.queries';
import { useAuth } from '@/context/auth/useAuth.hook';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';

import { AccountShell } from '@/components/layouts/account-shell/account-shell.component';
import { CompareProductList } from '@/components/lists/compare-product-list/compare-product-list.component';
import { ProductCategoryRows } from '@/components/lists/product-category-rows/product-category-rows.component';
import { FilterChipRow } from '@/components/navigation/filter-chip-row/filter-chip-row.component';
import { ProductListSkeleton } from '@/components/indicators/product-list-skeleton/product-list-skeleton.component';
import { ProductListSkeletonVariantEnum } from '@/components/indicators/product-list-skeleton/product-list-skeleton.constants';
import { ViewModeToggle } from '@/components/navigation/view-mode-toggle/view-mode-toggle.component';
import { ProductViewModeEnum } from '@/components/navigation/view-mode-toggle/view-mode-toggle.constants';

import { UNDO_SHOWN_MS } from './my-products.constants';
import type { ILandingProductRow } from '@smetka/shared-types';

import type { TToggleFollowVariables } from './my-products.types';

// Product cards share the three-dot menu with search. Removing a favourite
// here also offers Undo for a few seconds.
export const MyProducts = () => {
  const t = useTranslations('Account');
  const tp = useTranslations('ProductsPage');
  const tc = useTranslations('Compare');
  const lastToggle = useMutationState<TToggleFollowVariables | undefined>({
    filters: { mutationKey: WATCHLIST_TOGGLE_KEY, status: 'success' },
    select: (mutation) => mutation.state.variables as TToggleFollowVariables | undefined,
  }).at(-1);
  const { mutate } = useToggleFollowMutation();
  const { isAuthenticated } = useAuth();
  const localName = useLocalName();

  const [dismissed, setDismissed] = useState<TToggleFollowVariables | undefined>(undefined);
  const [view, setView] = useState(ProductViewModeEnum.All);
  const [q, setQ] = useState<string | undefined>();
  // the toggle flips at once; the heavier list catches up
  const shownView = useDeferredValue(view);
  const [departmentId, setDepartmentId] = useState<string | undefined>();
  const [categoryId, setCategoryId] = useState<string | undefined>();

  // until the new view has rendered, its placeholder instead of the old one
  const pendingSkeleton =
    view === shownView ? undefined : view === ProductViewModeEnum.All ? (
      <ProductListSkeleton variant={ProductListSkeletonVariantEnum.Grid} />
    ) : (
      <ProductListSkeleton variant={ProductListSkeletonVariantEnum.Rows} withChips={!departmentId} />
    );
  const departments = useWatchlistProductRowsQuery(undefined, isAuthenticated);
  const subcategories = useWatchlistProductRowsQuery(departmentId, isAuthenticated && Boolean(departmentId));
  const subcategoryRows =
    departmentId && subcategories.data?.department?.id === departmentId ? subcategories.data.rows : [];
  const toOption = (r: ILandingProductRow) => ({
    id: r.category.id,
    label: localName({ mk: r.category.name, en: r.category.nameEn, sq: r.category.nameSq }),
    count: r.total,
  });
  const departmentOptions = (departments.data?.rows ?? []).map(toOption);
  const subcategoryOptions = subcategoryRows.map(toOption);
  const pickDepartment = (id: string | undefined) => {
    setDepartmentId(id);
    setCategoryId(undefined);
  };
  // "By category" until a subcategory is picked (then its products in the grid)
  const showRows = shownView === ProductViewModeEnum.Categories && !categoryId;
  // a search has its own rows (only its matches); the chips keep every category
  const searchRows = useWatchlistProductRowsQuery(departmentId, isAuthenticated && showRows && Boolean(q), q);
  const rowsQuery = q ? searchRows : departmentId ? subcategories : departments;
  // another department's old rows aren't this one's
  const rows = rowsQuery.data?.department?.id === departmentId ? (rowsQuery.data?.rows ?? []) : [];

  const undo = lastToggle && !lastToggle.follow && lastToggle !== dismissed ? lastToggle : undefined;

  useEffect(() => {
    if (!undo) return;
    const timer = window.setTimeout(() => setDismissed(undo), UNDO_SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [undo]);

  return (
    <AccountShell title={t('myProducts')}>
      <CompareProductList
        followed
        departmentId={departmentId}
        categoryId={categoryId}
        toolbar={
          <ViewModeToggle
            value={view}
            onChange={(mode) => {
              // a new view starts from the top, without the other one's picks
              setView(mode);
              pickDepartment(undefined);
            }}
          />
        }
        filters={
          departmentOptions.length > 1 ? (
            <>
              {/* like /products: department chips in "All"; in "By category" only
                  an opened department's subcategories, and a way back */}
              {view === ProductViewModeEnum.All ? (
                <FilterChipRow
                  label={tp('departmentsLabel')}
                  allLabel={tp('all')}
                  options={departmentOptions}
                  value={departmentId}
                  onChange={pickDepartment}
                />
              ) : departmentId ? (
                <button
                  type="button"
                  onClick={() => pickDepartment(undefined)}
                  className="inline-flex items-center gap-1 self-start py-1 text-sm font-medium text-teal hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
                >
                  <ArrowLeftIcon aria-hidden className="size-4" />
                  {tp('allDepartments')}
                </button>
              ) : null}
              {subcategoryOptions.length > 1 ? (
                <FilterChipRow
                  label={tp('subcategoriesLabel')}
                  allLabel={tp('allInDepartment')}
                  options={subcategoryOptions}
                  value={categoryId}
                  onChange={setCategoryId}
                />
              ) : null}
            </>
          ) : null
        }
        showRows={showRows}
        onSearchChange={setQ}
        pendingSkeleton={pendingSkeleton}
        rowsView={
          <ProductCategoryRows
            q={q}
            rows={rows}
            // another department's old rows aren't shown, so its wait is a load, not an empty list
            isLoading={rowsQuery.isLoading || (rowsQuery.isPlaceholderData && rowsQuery.data?.department?.id !== departmentId)}
            isError={rowsQuery.isError}
            withChips={!departmentId}
            isStale={rowsQuery.isPlaceholderData}
            emptyText={q ? tc('noMatch', { q }) : t('myProductsEmpty')}
            hrefOf={(c, sub) => `#${(sub ?? c).id}`}
            onViewAll={(category, sub) => {
              // a department row (or its picked chip), or an open department's subcategory row
              if (departmentId) return setCategoryId(category.id);
              setDepartmentId(category.id);
              setCategoryId(sub?.id);
            }}
            followed
          />
        }
        label={t('myProducts')}
        emptyText={t('myProductsEmpty')}
      />
      <p className="mt-6 text-sm text-slate">
        {t('lookingForMore')}{' '}
        <Link href="/products" className="font-medium text-teal hover:underline">
          {t('browseAll')}
        </Link>
      </p>
      {undo ? (
        <div
          role="status"
          className="fixed inset-x-4 bottom-4 z-40 mx-auto flex max-w-md items-center justify-between gap-3 rounded-card bg-ink px-4 py-3 text-sm text-paper shadow-xl sm:inset-x-auto sm:right-6 sm:bottom-6"
        >
          <span>{t('removed')}</span>
          <button
            type="button"
            onClick={() => {
              setDismissed(undo);
              mutate({ goldProductId: undo.goldProductId, follow: true });
            }}
            className="rounded-control px-2 py-1 font-semibold text-paper underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
          >
            {t('undo')}
          </button>
        </div>
      ) : null}
    </AccountShell>
  );
};
