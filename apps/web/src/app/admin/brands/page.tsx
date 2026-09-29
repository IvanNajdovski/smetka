'use client';

import { useState } from 'react';

import { useBrandsCountQuery, useBrandsQuery, useMergeBrandsMutation } from '@/api/queries/admin/admin.queries';

import { useDebounce } from '@/hooks/use-debounce/use-debounce.hook';
import { AdminShell } from '@/components/layouts/admin-shell/admin-shell.component';
import { BrandAdminCard } from '@/components/cards/brand-admin-card/brand-admin-card.component';
import { Skeleton } from '@/components/indicators/skeleton/skeleton.component';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';

const PAGE_SIZE = 50;

const BrandsPage = () => {
  const [search, setSearch] = useState('');
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [missingWebsite, setMissingWebsite] = useState(false);
  const [missingLogo, setMissingLogo] = useState(false);
  const [missingImage, setMissingImage] = useState(false);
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
      <div className="mb-6">
        <h1 className="text-lg font-semibold text-foreground">Brands</h1>
        <p className="mt-1 text-sm text-slate">
          Manually add a website URL or upload a brand image for anything the automated pass
          (services/ingest/brand_logos.py) couldn&apos;t verify. Sorted by product count — highest-impact
          brands first. Select two or more to merge duplicates (e.g. casing/script variants of the same
          real brand).
        </p>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-4">
        <input
          type="text"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setLimit(PAGE_SIZE);
          }}
          placeholder="Search brands…"
          className="w-72 rounded-md border border-ink-2/20 bg-surface px-3 py-2 text-sm text-foreground focus:border-teal focus:outline-none"
        />
        <label className="flex items-center gap-1.5 text-sm text-slate">
          <input
            type="checkbox"
            checked={flaggedOnly}
            onChange={(e) => {
              setFlaggedOnly(e.target.checked);
              setLimit(PAGE_SIZE);
            }}
          />
          Flagged for review only
        </label>
        <label className="flex items-center gap-1.5 text-sm text-slate">
          <input
            type="checkbox"
            checked={missingWebsite}
            onChange={(e) => {
              setMissingWebsite(e.target.checked);
              setLimit(PAGE_SIZE);
            }}
          />
          Missing website
        </label>
        <label className="flex items-center gap-1.5 text-sm text-slate">
          <input
            type="checkbox"
            checked={missingLogo}
            onChange={(e) => {
              setMissingLogo(e.target.checked);
              setLimit(PAGE_SIZE);
            }}
          />
          Missing logo
        </label>
        <label className="flex items-center gap-1.5 text-sm text-slate">
          <input
            type="checkbox"
            checked={missingImage}
            onChange={(e) => {
              setMissingImage(e.target.checked);
              setLimit(PAGE_SIZE);
            }}
          />
          Missing image
        </label>
        <span className="text-sm text-slate">
          {countQuery.isLoading ? 'counting…' : `${countQuery.data?.count ?? 0} total`}
        </span>
      </div>

      {brandsQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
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
        <p className="text-sm text-slate">No brands found.</p>
      )}

      {brandsQuery.data && brandsQuery.data.length >= limit ? (
        <div className="mt-6 flex justify-center">
          <ActionButton variant="neutral" onClick={() => setLimit((l) => l + PAGE_SIZE)}>
            Load more
          </ActionButton>
        </div>
      ) : null}

      {selectedIds.size >= 2 ? (
        <div className="fixed inset-x-0 bottom-0 border-t border-ink-2/10 bg-background px-6 py-4 sm:px-10">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3">
            <span className="text-sm text-slate">{selectedIds.size} selected</span>
            <select
              value={keeperId ?? ''}
              onChange={(e) => setKeeperId(e.target.value)}
              className="rounded-md border border-ink-2/20 bg-surface px-2 py-1 text-sm text-foreground"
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
            <ActionButton variant="approve" onClick={handleMerge} loading={mergeMutation.isPending} disabled={!canMerge}>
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
