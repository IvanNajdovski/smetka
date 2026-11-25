'use client';

import { useState } from 'react';

import { ManufacturerAdminFilterEnum } from '@smetka/shared-types';

import { useCreateManufacturerMutation } from '@/api/queries/admin/admin.queries';
import { useManufacturersPageQuery } from '@/api/queries/admin/admin-data.queries';
import { useAdminListParams } from '@/hooks/use-admin-list-params/use-admin-list-params.hook';
import { AdminDataList } from '@/components/layouts/admin-data-list/admin-data-list.component';
import type { IAdminListViewProps } from '@/components/layouts/admin-data-list/admin-data-list.types';
import { withFixedFilter } from '@/utils/helpers/admin-data.helpers';
import { ManufacturerAdminCard } from '@/components/cards/manufacturer-admin-card/manufacturer-admin-card.component';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';

const PAGE_SIZE = 48;
const FILTERS = [
  { key: ManufacturerAdminFilterEnum.Unreleased, label: 'Not released' },
  { key: ManufacturerAdminFilterEnum.NoWebsite, label: 'No website' },
  { key: ManufacturerAdminFilterEnum.NoLogo, label: 'No logo' },
  { key: ManufacturerAdminFilterEnum.NoEnglish, label: 'No English name' },
  { key: ManufacturerAdminFilterEnum.NoBrands, label: 'No brands' },
];

export const ManufacturerAdminList = ({ fixedFilter, title, description }: IAdminListViewProps) => {
  const params = useAdminListParams();
  const manufacturersQuery = useManufacturersPageQuery({
    search: params.query,
    filter: withFixedFilter(params.filter, fixedFilter),
    limit: PAGE_SIZE,
    offset: params.page * PAGE_SIZE,
  });
  const createMutation = useCreateManufacturerMutation();
  const [newName, setNewName] = useState('');
  const data = manufacturersQuery.data;

  const handleCreate = () => {
    if (!newName.trim()) return;
    createMutation.mutate({ name: newName.trim() }, { onSuccess: () => setNewName('') });
  };

  return (
    <AdminDataList
      title={title ?? 'Manufacturers'}
      description={
        description ??
        'The companies behind brands: Pomurske mlekarne makes Livada, Podravka makes Lino and Vegeta. Link a brand to its maker with “Made by” on the Brands page; the brand stays what shoppers see on the pack.'
      }
      searchPlaceholder="Search by any name…"
      filters={FILTERS.filter((f) => f.key !== fixedFilter)}
      filterCounts={data?.filterCounts}
      params={params}
      total={data?.total}
      pageSize={PAGE_SIZE}
      isLoading={manufacturersQuery.isLoading}
      isFetching={manufacturersQuery.isPlaceholderData}
      isEmpty={!data?.items.length}
      toolbar={
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleCreate();
            }}
            placeholder="New manufacturer name"
            aria-label="New manufacturer name"
            className="w-60 rounded-lg border border-line bg-surface px-3 py-1.5 text-sm text-foreground outline-none transition-colors placeholder:text-slate/60 focus:border-teal focus:ring-2 focus:ring-teal/20"
          />
          <ActionButton variant="approve" onClick={handleCreate} disabled={!newName.trim()} loading={createMutation.isPending}>
            Add
          </ActionButton>
          {createMutation.error ? (
            <FormBanner tone="error">{ErrorHelpers.getApiErrorMessage(createMutation.error, 'Could not add the manufacturer.')}</FormBanner>
          ) : null}
        </div>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {data?.items.map((manufacturer) => <ManufacturerAdminCard key={manufacturer.id} manufacturer={manufacturer} />)}
      </div>
    </AdminDataList>
  );
};
