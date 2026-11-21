'use client';

import { useState } from 'react';

import { useBrandsCountQuery, useBrandsQuery, useMergeBrandsMutation } from '@/api/queries/admin/admin.queries';

import { useDebounce } from '@/hooks/use-debounce/use-debounce.hook';
import { AdminShell } from '@/components/layouts/admin-shell/admin-shell.component';
import { BrandAdminCard } from '@/components/cards/brand-admin-card/brand-admin-card.component';
import { Skeleton } from '@/components/indicators/skeleton/skeleton.component';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { FilterChip } from '@/components/inputs/filter-chip/filter-chip.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';

const PAGE_SIZE = 50;

const BrandsPage = () => {
  const [search, setSearch] = useState('');
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [missingWebsite, setMissingWebsite] = useState(false);
  const [missingLogo, setMissingLogo] = useState(false);
  const [missingImage, setMissingImage] = useState(false);
  const [logoPending, setLogoPending] = useState(false);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [keeperId, setKeeperId] = useState<string | undefined>(undefined);

  const debouncedSearch = useDebounce(search, 300);
  const filterParams = {
    search: debouncedSearch || undefined,
    checkRelatedProducts: flaggedOnly || undefined,
    missingWebsite: missingWebsite || undefined,
    missingLogo: missingLogo || undefined,
    missingImage: missingImage || undefined,
    logoPending: logoPending || undefined,
  };
  const brandsQuery = useBrandsQuery({ ...filterParams, limit });
  const countQuery = useBrandsCountQuery(filterParams);
  const mergeMutation = useMergeBrandsMutation();

  // same "keeper defaults to the first still-selected id" behavior as the
  // Catalog page's product merge — see CatalogPage's toggleSelect.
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

  // changing a filter starts the list again from the first page
  const withReset = (set: (value: boolean) => void) => (value: boolean) => {
    set(value);
    setLimit(PAGE_SIZE);
  };

  const canMerge = selectedIds.size >= 2 && Boolean(keeperId);

  const handleMerge = () => {
    if (!canMerge || !keeperId) return;
    mergeMutation.mutate(
      { keeperBrandId: keeperId, memberBrandIds: Array.from(selectedIds) },
      {
        onSuccess: () => {
          setSelectedIds(new Set());
          setKeeperId(undefined);
        },
      },
    );
  };

  return (
    <AdminShell title="Brands" wide>
      <div className="mb-5">
        <div className="flex items-baseline gap-3">
          <h1 className="text-xl font-semibold text-foreground">Brands</h1>
          <span className="rounded-full bg-ink-2/5 px-2.5 py-0.5 text-xs text-slate">
            {countQuery.isLoading ? 'counting…' : `${(countQuery.data?.count ?? 0).toLocaleString()} brands`}
          </span>
        </div>
        <p className="mt-1 max-w-2xl text-sm text-slate">
          Add a website, logo or cover image where the automated pass found none. Brands on the most widely sold products come first (the chain count on each card).
          Select two or more to merge duplicates.
        </p>
      </div>

      <div className="mb-5 flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setLimit(PAGE_SIZE);
          }}
          placeholder="Search brands…"
          aria-label="Search brands"
          className="mr-2 w-72 rounded-lg border border-line bg-surface px-3 py-1.5 text-sm text-foreground outline-none transition-colors placeholder:text-slate/60 focus:border-teal focus:ring-2 focus:ring-teal/20"
        />
        <FilterChip label="Flagged for review" checked={flaggedOnly} onChange={withReset(setFlaggedOnly)} />
        <FilterChip label="No website" checked={missingWebsite} onChange={withReset(setMissingWebsite)} />
        <FilterChip label="No logo" checked={missingLogo} onChange={withReset(setMissingLogo)} />
        <FilterChip label="No image" checked={missingImage} onChange={withReset(setMissingImage)} />
        <FilterChip label="Logo to upload" checked={logoPending} onChange={withReset(setLogoPending)} />
      </div>

      {brandsQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <Skeleton className="h-56 w-full rounded-lg" />
          <Skeleton className="h-56 w-full rounded-lg" />
          <Skeleton className="h-56 w-full rounded-lg" />
        </div>
      ) : brandsQuery.data && brandsQuery.data.length > 0 ? (
        <div className="grid grid-cols-1 gap-4 pb-20 sm:grid-cols-2 xl:grid-cols-3">
          {brandsQuery.data.map((brand) => (
            <BrandAdminCard
              key={brand.id}
              brand={brand}
              selected={selectedIds.has(brand.id)}
              onToggleSelect={() => toggleSelect(brand.id)}
            />
          ))}
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-line px-6 py-12 text-center text-sm text-slate">
          No brands match these filters.
        </div>
      )}

      {brandsQuery.data && brandsQuery.data.length >= limit ? (
        <div className="mt-6 flex justify-center">
          <ActionButton variant="neutral" onClick={() => setLimit((l) => l + PAGE_SIZE)}>
            Load more
          </ActionButton>
        </div>
      ) : null}

      {selectedIds.size >= 2 ? (
        <div className="fixed inset-x-0 bottom-4 z-20 flex justify-center px-4 lg:left-56">
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3 shadow-lg">
            <span className="text-sm font-medium text-foreground">{selectedIds.size} selected</span>
            <select
              value={keeperId ?? ''}
              onChange={(e) => setKeeperId(e.target.value)}
              aria-label="Brand to keep"
              className="rounded-lg border border-line bg-background px-2 py-1.5 text-sm text-foreground"
            >
              {Array.from(selectedIds).map((id) => {
                const brand = brandsQuery.data?.find((b) => b.id === id);
                return (
                  <option key={id} value={id}>
                    keep: {brand?.canonicalName ?? id}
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

export default BrandsPage;
