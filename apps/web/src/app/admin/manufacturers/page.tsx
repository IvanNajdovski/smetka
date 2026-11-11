'use client';

import { useState } from 'react';

import { useCreateManufacturerMutation, useManufacturersQuery } from '@/api/queries/admin/admin.queries';

import { useDebounce } from '@/hooks/use-debounce/use-debounce.hook';
import { AdminShell } from '@/components/layouts/admin-shell/admin-shell.component';
import { ManufacturerAdminCard } from '@/components/cards/manufacturer-admin-card/manufacturer-admin-card.component';
import { Skeleton } from '@/components/indicators/skeleton/skeleton.component';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';

const PAGE_SIZE = 50;

const ManufacturersPage = () => {
  const [search, setSearch] = useState('');
  const [newName, setNewName] = useState('');
  const [limit, setLimit] = useState(PAGE_SIZE);

  const debouncedSearch = useDebounce(search, 300);
  const manufacturersQuery = useManufacturersQuery({ search: debouncedSearch || undefined, limit });
  const createMutation = useCreateManufacturerMutation();

  const handleCreate = () => {
    if (!newName.trim()) return;
    createMutation.mutate({ name: newName.trim() }, { onSuccess: () => setNewName('') });
  };

  return (
    <AdminShell title="Manufacturers" wide>
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-foreground">Manufacturers</h1>
        <p className="mt-1 text-sm text-slate">
          The companies behind brands — Pomurske mlekarne makes Livada, Podravka makes Lino and Vegeta. Link a
          brand to its maker with “Made by” on the Brands page; the brand itself stays what shoppers see on the pack.
        </p>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input
          id="manufacturer-search"
          type="text"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setLimit(PAGE_SIZE);
          }}
          placeholder="Search manufacturers…"
          className="w-72 rounded-lg border border-line bg-surface px-3 py-2 text-sm text-foreground outline-none transition-colors placeholder:text-slate/60 focus:border-teal focus:ring-2 focus:ring-teal/20"
        />
        <div className="flex items-center gap-2">
          <input
            id="manufacturer-new-name"
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleCreate();
            }}
            placeholder="New manufacturer name"
            className="w-60 rounded-lg border border-line bg-surface px-3 py-2 text-sm text-foreground outline-none transition-colors placeholder:text-slate/60 focus:border-teal focus:ring-2 focus:ring-teal/20"
          />
          <ActionButton variant="approve" onClick={handleCreate} disabled={!newName.trim()} loading={createMutation.isPending}>
            Add
          </ActionButton>
        </div>
      </div>

      {createMutation.error ? (
        <div className="mb-4">
          <FormBanner tone="error">{ErrorHelpers.getApiErrorMessage(createMutation.error, 'Could not add the manufacturer.')}</FormBanner>
        </div>
      ) : null}

      {manufacturersQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : manufacturersQuery.data && manufacturersQuery.data.length > 0 ? (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {manufacturersQuery.data.map((manufacturer) => (
              <ManufacturerAdminCard key={manufacturer.id} manufacturer={manufacturer} />
            ))}
          </div>
          {manufacturersQuery.data.length >= limit ? (
            <div className="mt-6">
              <ActionButton variant="neutral" onClick={() => setLimit((n) => n + PAGE_SIZE)}>
                Show more
              </ActionButton>
            </div>
          ) : null}
        </>
      ) : (
        <p className="text-sm text-slate">
          {debouncedSearch ? 'No manufacturers match that search.' : 'No manufacturers yet — add one above or from a brand card.'}
        </p>
      )}
    </AdminShell>
  );
};

export default ManufacturersPage;
