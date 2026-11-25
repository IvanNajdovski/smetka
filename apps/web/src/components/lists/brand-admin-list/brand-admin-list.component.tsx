'use client';

import { useState } from 'react';

import { BrandAdminFilterEnum } from '@smetka/shared-types';

import { useMergeBrandsMutation } from '@/api/queries/admin/admin.queries';
import { useBrandsPageQuery } from '@/api/queries/admin/admin-data.queries';
import { useAdminListParams } from '@/hooks/use-admin-list-params/use-admin-list-params.hook';
import { AdminDataList } from '@/components/layouts/admin-data-list/admin-data-list.component';
import type { IAdminListViewProps } from '@/components/layouts/admin-data-list/admin-data-list.types';
import { withFixedFilter } from '@/utils/helpers/admin-data.helpers';
import { BrandAdminCard } from '@/components/cards/brand-admin-card/brand-admin-card.component';
import { MergeBar } from '@/components/layouts/merge-bar/merge-bar.component';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';

const PAGE_SIZE = 48;
const FILTERS = [
  { key: BrandAdminFilterEnum.Unreleased, label: 'Not released' },
  { key: BrandAdminFilterEnum.CheckRelated, label: 'Flagged for review' },
  { key: BrandAdminFilterEnum.NoWebsite, label: 'No website' },
  { key: BrandAdminFilterEnum.NoLogo, label: 'No logo' },
  { key: BrandAdminFilterEnum.NoImage, label: 'No image' },
  { key: BrandAdminFilterEnum.LogoPending, label: 'Logo to upload' },
  { key: BrandAdminFilterEnum.NoManufacturer, label: 'No manufacturer' },
  { key: BrandAdminFilterEnum.NoEnglish, label: 'No English name' },
];

export const BrandAdminList = ({ fixedFilter, title, description }: IAdminListViewProps) => {
  const params = useAdminListParams();
  const brandsQuery = useBrandsPageQuery({ search: params.query, filter: withFixedFilter(params.filter, fixedFilter), limit: PAGE_SIZE, offset: params.page * PAGE_SIZE });
  const mergeMutation = useMergeBrandsMutation();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [keeperId, setKeeperId] = useState<string | undefined>(undefined);
  // the selected brands' names, kept while paging (a selection can span pages)
  const [selectedNames, setSelectedNames] = useState<Record<string, string>>({});
  const data = brandsQuery.data;
  const canMerge = selectedIds.size >= 2 && Boolean(keeperId);

  // the keeper defaults to the first still-selected brand
  const toggleSelect = (id: string, name: string) => {
    setSelectedNames((prev) => ({ ...prev, [id]: name }));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      if (!next.has(keeperId ?? '')) setKeeperId(Array.from(next)[0]);
      return next;
    });
  };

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
    <>
      <AdminDataList
        title={title ?? 'Brands'}
        description={
          description ??
          "Add a website, logo or cover image where the automated pass found none. Brands on the most widely sold products come first (the chain count on each card). Search finds any name: Macedonian, English, the listings' spellings. Select two or more to merge duplicates."
        }
        searchPlaceholder="Search by any name…"
        filters={FILTERS.filter((f) => f.key !== fixedFilter)}
        filterCounts={data?.filterCounts}
        params={params}
        total={data?.total}
        pageSize={PAGE_SIZE}
        isLoading={brandsQuery.isLoading}
        isFetching={brandsQuery.isPlaceholderData}
        isEmpty={!data?.items.length}
      >
        <div className="grid grid-cols-1 gap-4 pb-20 sm:grid-cols-2 xl:grid-cols-3">
          {data?.items.map((brand) => (
            <BrandAdminCard
              key={brand.id}
              brand={brand}
              selected={selectedIds.has(brand.id)}
              onToggleSelect={() => toggleSelect(brand.id, brand.canonicalName)}
            />
          ))}
        </div>
      </AdminDataList>

      <MergeBar
        noun="Brand"
        options={Array.from(selectedIds).map((id) => ({ id, label: selectedNames[id] ?? id }))}
        keeperId={keeperId}
        onKeeperChange={setKeeperId}
        onMerge={handleMerge}
        onClear={() => setSelectedIds(new Set())}
        isPending={mergeMutation.isPending}
        error={mergeMutation.error ? ErrorHelpers.getApiErrorMessage(mergeMutation.error, 'Merge failed — try again.') : undefined}
      />
    </>
  );
};
