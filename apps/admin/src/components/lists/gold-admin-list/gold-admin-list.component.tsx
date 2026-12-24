'use client';

import Link from 'next/link';
import { useState } from 'react';

import { GoldAdminFilterEnum, GoldStatusEnum } from '@smetka/shared-types';

import { useMergeProductsMutation, useReviewQueueCountsQuery } from '@/api/queries/admin/admin.queries';
import { useGoldPageQuery } from '@/api/queries/admin/admin-data.queries';
import { evidenceLines } from '@/components/cards/audit-finding-card/audit-finding-card.helpers';
import { WarningTag } from '@/components/indicators/warning-tag/warning-tag.component';
import { BaseSelect } from '@/components/inputs/base-select/base-select.component';
import { GoldRowImages } from '@/components/lists/gold-row-images/gold-row-images.component';
import { MergeBar } from '@/components/layouts/merge-bar/merge-bar.component';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';
import { useAdminListParams } from '@/hooks/use-admin-list-params/use-admin-list-params.hook';
import { AdminDataList } from '@/components/layouts/admin-data-list/admin-data-list.component';
import type { IAdminListViewProps } from '@/components/layouts/admin-data-list/admin-data-list.types';
import { sizeText, withFixedFilter } from '@/utils/helpers/admin-data.helpers';

const PAGE_SIZE = 50;
const SORTS = [
  { value: 'chains', label: 'Most widely sold first' },
  { value: 'warning', label: 'Newest warning first' },
];
const FILTERS = [
  { key: GoldAdminFilterEnum.HasWarning, label: 'Has a warning' },
  { key: GoldAdminFilterEnum.NoImage, label: 'No image' },
  { key: GoldAdminFilterEnum.CopyrightConflict, label: 'Copyright conflict' },
  { key: GoldAdminFilterEnum.UnknownSource, label: 'Image source unknown' },
  { key: GoldAdminFilterEnum.ChainPhoto, label: 'Chain photo (asking permission)' },
  { key: GoldAdminFilterEnum.Pending, label: 'Held (pending)' },
  { key: GoldAdminFilterEnum.NoEnglish, label: 'No English name' },
  { key: GoldAdminFilterEnum.NoBrand, label: 'No brand' },
  { key: GoldAdminFilterEnum.NoCategory, label: 'No category' },
  { key: GoldAdminFilterEnum.NoSize, label: 'No size' },
  { key: GoldAdminFilterEnum.SingleListing, label: 'One listing' },
  { key: GoldAdminFilterEnum.ThreePlusChains, label: '3+ chains' },
  { key: GoldAdminFilterEnum.FlaggedMember, label: 'Listing check flagged' },
];

export const GoldAdminList = ({ fixedFilter, title, description }: IAdminListViewProps) => {
  const params = useAdminListParams();
  const sort = params.get('sort') === 'warning' ? 'warning' : 'chains';
  const goldQuery = useGoldPageQuery({ sort, search: params.query, filter: withFixedFilter(params.filter, fixedFilter), limit: PAGE_SIZE, offset: params.page * PAGE_SIZE });
  const mergeMutation = useMergeProductsMutation();
  // the selection keeps names so it can span pages and searches
  const [selected, setSelected] = useState<Map<string, string>>(new Map());
  const [keeperId, setKeeperId] = useState<string | undefined>(undefined);
  const data = goldQuery.data;

  // the keeper defaults to the first still-selected product
  const toggleSelect = (id: string, name: string) => {
    const next = new Map(selected);
    if (next.has(id)) next.delete(id);
    else next.set(id, name);
    setSelected(next);
    if (!keeperId || !next.has(keeperId)) setKeeperId(next.keys().next().value);
  };

  const handleMerge = () => {
    if (!keeperId) return;
    mergeMutation.mutate(
      { keeperProductId: keeperId, memberProductIds: [...selected.keys()] },
      {
        onSuccess: () => {
          setSelected(new Map());
          setKeeperId(undefined);
        },
      },
    );
  };

  const { data: counts } = useReviewQueueCountsQuery();

  return (
    <>
    <AdminDataList
      title={title ?? 'Gold'}
      description={
        description ??
        "The products shoppers see, each made of chain listings. The most widely sold come first. Search finds any name (Macedonian, English, the listings' own text, the brand) or a barcode. Every image shows on its row: click one to see it full size or remove it, and use + (click or drop files) to add more. Open a product to order or credit its images, edit it, link, unlink or split listings. A tag under the name is a warning from the nightly audit, with what it saw and since when (hover for what to do): red is likely wrong, amber worth a look; open the product to settle it. Tick two or more to merge duplicates: listings, images and barcodes all move to the one you keep."
      }
      searchPlaceholder="Search by any name or barcode…"
      toolbar={
        <>
          <div className="w-56">
            <BaseSelect aria-label="Order" options={SORTS} value={sort} onChange={(e) => params.set('sort', e.target.value === 'chains' ? undefined : e.target.value)} />
          </div>
          {fixedFilter ? null : (
            <Link
              href="/to-review?tab=duplicates"
              className="rounded-chip border border-line px-3 py-1 text-sm text-foreground hover:border-ink-2/40"
            >
              Possible duplicates{counts ? ` · ${counts.duplicates.toLocaleString()}` : ''}
            </Link>
          )}
        </>
      }
      filters={FILTERS.filter((f) => f.key !== fixedFilter)}
      filterCounts={data?.filterCounts}
      params={params}
      total={data?.total}
      pageSize={PAGE_SIZE}
      isLoading={goldQuery.isLoading}
      isFetching={goldQuery.isPlaceholderData}
      isEmpty={!data?.items.length}
    >
      <div className="overflow-x-auto rounded-lg border border-line pb-16">
        <table className="w-full min-w-[52rem] text-left text-sm">
          <thead className="border-b border-line text-xs text-slate">
            <tr>
              <th className="w-8 py-2 pl-3 font-medium">
                <span className="sr-only">Select to merge</span>
              </th>
              <th className="min-w-14 px-3 py-2 font-medium">
                <span className="sr-only">Images</span>
              </th>
              <th className="px-3 py-2 font-medium">Name</th>
              <th className="px-3 py-2 font-medium">Brand</th>
              <th className="px-3 py-2 font-medium">Category</th>
              <th className="px-3 py-2 font-medium">Size</th>
              <th className="px-3 py-2 font-medium">Chains</th>
              <th className="px-3 py-2 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {data?.items.map((row) => (
              <tr key={row.id} className={`border-b border-line last:border-0 ${selected.has(row.id) ? 'bg-teal/5' : 'hover:bg-ink-2/5'}`}>
                <td className="py-2 pl-3">
                  <input
                    type="checkbox"
                    checked={selected.has(row.id)}
                    onChange={() => toggleSelect(row.id, row.canonicalName)}
                    aria-label={`Select ${row.canonicalName} to merge`}
                    className="h-4 w-4 accent-teal"
                  />
                </td>
                <td className="px-3 py-2">
                  <GoldRowImages productId={row.id} productName={row.canonicalName} images={row.gallery ?? []} />
                </td>
                <td className="px-3 py-2">
                  <Link href={`/gold/${row.id}`} className="font-medium text-foreground hover:text-teal hover:underline">
                    {row.canonicalName}
                  </Link>
                  <div className={row.canonicalNameEn ? 'text-xs text-ink-2' : 'text-xs italic text-amber'}>
                    {row.canonicalNameEn ?? 'no English name'}
                  </div>
                  {row.warnings?.length ? (
                    <ul className="mt-1 flex flex-col gap-1">
                      {row.warnings.map((w) => (
                        <li key={w.kind} className="flex items-baseline gap-2 text-xs text-ink-2">
                          <WarningTag kind={w.kind} score={w.score} since={w.since} />
                          <span className="line-clamp-2 max-w-md">{evidenceLines(w)[0]}</span>
                          <span className="whitespace-nowrap text-slate">{w.since}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </td>
                <td className="px-3 py-2">{row.brandName ?? <span className="italic text-slate">—</span>}</td>
                <td className="px-3 py-2 text-xs">
                  {row.categoryName ?? <span className="italic text-amber">none</span>}
                  {row.departmentName && row.departmentName !== row.categoryName ? <div className="text-slate">{row.departmentName}</div> : null}
                </td>
                <td className="whitespace-nowrap px-3 py-2">
                  {sizeText(row.sizeValue, row.sizeUnit, row.packageSize) ?? <span className="italic text-amber">none</span>}
                </td>
                <td className="whitespace-nowrap px-3 py-2 tabular-nums">
                  {row.chainCount}
                  <span className="text-xs text-slate"> · {row.listingCount} listings</span>
                </td>
                <td className="px-3 py-2 text-xs">
                  {row.status === GoldStatusEnum.Pending ? (
                    <span className="text-amber" title={row.releaseBlockers?.join(', ')}>
                      held{row.releaseBlockers?.length ? `: ${row.releaseBlockers.join(', ')}` : ''}
                    </span>
                  ) : (
                    <span className="text-teal">released</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AdminDataList>
    <MergeBar
      noun="Product"
      options={[...selected].map(([id, label]) => ({ id, label }))}
      keeperId={keeperId}
      onKeeperChange={setKeeperId}
      onMerge={handleMerge}
      onClear={() => setSelected(new Map())}
      isPending={mergeMutation.isPending}
      error={mergeMutation.error ? ErrorHelpers.getApiErrorMessage(mergeMutation.error, 'Merge failed — try again.') : undefined}
    />
    </>
  );
};
