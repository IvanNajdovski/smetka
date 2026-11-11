'use client';

import { useMemo, useState } from 'react';

import {
  useCatalogCategoriesQuery,
  useCatalogProductsQuery,
  useCategorySuggestionsQuery,
  useMergeProductsMutation,
} from '@/api/queries/admin/admin.queries';

import { useDebounce } from '@/hooks/use-debounce/use-debounce.hook';
import { AdminShell } from '@/components/layouts/admin-shell/admin-shell.component';
import { CategorySelect } from '@/components/inputs/category-select/category-select.component';
import type { ICategorySelectValue } from '@/components/inputs/category-select/category-select.types';
import { CatalogProductCard } from '@/components/cards/catalog-product-card/catalog-product-card.component';
import { CategorySuggestionCard } from '@/components/cards/category-suggestion-card/category-suggestion-card.component';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { Skeleton } from '@/components/indicators/skeleton/skeleton.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';

import { parseSizeFilter } from './catalog.helpers';

const CatalogPage = () => {
  const [categorySelection, setCategorySelection] = useState<ICategorySelectValue>({
    categoryId: undefined,
    subcategoryIds: [],
  });
  const [search, setSearch] = useState('');
  const [sizeFilterText, setSizeFilterText] = useState('');
  const [dismissedSuggestionIds, setDismissedSuggestionIds] = useState<Set<string>>(new Set());
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [keeperId, setKeeperId] = useState<string | undefined>(undefined);

  const debouncedSearch = useDebounce(search, 300);
  const debouncedSizeFilterText = useDebounce(sizeFilterText, 300);
  const sizeFilter = parseSizeFilter(debouncedSizeFilterText);

  const categoriesQuery = useCatalogCategoriesQuery();
  const productsQuery = useCatalogProductsQuery({
    categoryId: categorySelection.categoryId,
    subcategoryIds: categorySelection.subcategoryIds,
    search: debouncedSearch || undefined,
    sizeValue: sizeFilter?.sizeValue,
    sizeUnit: sizeFilter?.sizeUnit,
  });
  const suggestionsQuery = useCategorySuggestionsQuery(categorySelection.categoryId);
  const mergeMutation = useMergeProductsMutation();

  const suggestions = useMemo(
    () => (suggestionsQuery.data ?? []).filter((s) => !dismissedSuggestionIds.has(s.product.id)),
    [suggestionsQuery.data, dismissedSuggestionIds],
  );

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      if (!next.has(keeperId ?? '')) {
        setKeeperId(Array.from(next)[0]);
      }
      return next;
    });
  };

  const canMerge = selectedIds.size >= 2 && Boolean(keeperId);

  const handleMerge = () => {
    if (!canMerge || !keeperId) return;
    mergeMutation.mutate(
      { keeperProductId: keeperId, memberProductIds: Array.from(selectedIds) },
      {
        onSuccess: () => {
          setSelectedIds(new Set());
          setKeeperId(undefined);
        },
      },
    );
  };

  return (
    <AdminShell title="Catalog" wide>
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-foreground">Product catalog</h1>
        <p className="mt-1 text-sm text-slate">
          Browse by category, split or attach raw per-chain items on a product, merge duplicates.
        </p>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        {categoriesQuery.data ? (
          <CategorySelect categories={categoriesQuery.data} value={categorySelection} onChange={setCategorySelection} />
        ) : (
          <Skeleton className="h-9 w-48" />
        )}
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search products…"
          aria-label="Search products"
          className="rounded-lg border border-line bg-surface px-3 py-2 text-sm text-foreground outline-none transition-colors placeholder:text-slate/60 focus:border-teal focus:ring-2 focus:ring-teal/20"
        />
        <input
          type="text"
          value={sizeFilterText}
          onChange={(e) => setSizeFilterText(e.target.value)}
          placeholder="Size, e.g. 500ml or 1kg"
          aria-label="Size filter"
          className="w-40 rounded-lg border border-line bg-surface px-3 py-2 text-sm text-foreground outline-none transition-colors placeholder:text-slate/60 focus:border-teal focus:ring-2 focus:ring-teal/20"
        />
        {sizeFilterText && !parseSizeFilter(sizeFilterText) ? (
          <span className="text-xs text-slate">Format: 500ml, 1kg, 330g, 0.5l</span>
        ) : null}
      </div>

      {categorySelection.categoryId && suggestions.length > 0 ? (
        <div className="mb-4 space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-slate">Maybe belongs here</h2>
          {suggestions.map((s) => (
            <CategorySuggestionCard
              key={s.product.id}
              suggestion={s}
              categoryId={categorySelection.categoryId!}
              onDismiss={() => setDismissedSuggestionIds((prev) => new Set(prev).add(s.product.id))}
            />
          ))}
        </div>
      ) : null}

      {productsQuery.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : !categorySelection.categoryId && !search && !sizeFilter ? (
        <div className="rounded-lg border border-dashed border-line px-6 py-12 text-center text-sm text-slate">
          Pick a category or search to browse products.
        </div>
      ) : productsQuery.data && productsQuery.data.length > 0 ? (
        <div className="space-y-3 pb-20">
          {productsQuery.data.map((product) => (
            <CatalogProductCard
              key={product.id}
              product={product}
              selected={selectedIds.has(product.id)}
              onToggleSelect={() => toggleSelect(product.id)}
            />
          ))}
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-line px-6 py-12 text-center text-sm text-slate">
          No products match.
        </div>
      )}

      {selectedIds.size >= 2 ? (
        <div className="fixed inset-x-0 bottom-4 z-20 flex justify-center px-4 lg:left-56">
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3 shadow-lg">
            <span className="text-sm font-medium text-foreground">{selectedIds.size} selected</span>
            <select
              value={keeperId ?? ''}
              onChange={(e) => setKeeperId(e.target.value)}
              className="rounded-lg border border-line bg-surface px-2 py-1 text-sm text-foreground"
            >
              {Array.from(selectedIds).map((id) => {
                const product = productsQuery.data?.find((p) => p.id === id);
                return (
                  <option key={id} value={id}>
                    keep: {product?.canonicalName ?? id}
                  </option>
                );
              })}
            </select>
            <ActionButton variant="primary" onClick={handleMerge} loading={mergeMutation.isPending} disabled={!canMerge}>
              Merge selected
            </ActionButton>
            <ActionButton variant="neutral" onClick={() => setSelectedIds(new Set())}>
              Clear
            </ActionButton>
            {mergeMutation.error ? (
              <FormBanner tone="error">
                {ErrorHelpers.getApiErrorMessage(mergeMutation.error, 'Merge failed — try again.')}
              </FormBanner>
            ) : null}
          </div>
        </div>
      ) : null}
    </AdminShell>
  );
};

export default CatalogPage;
