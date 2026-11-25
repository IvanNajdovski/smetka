'use client';

import Link from 'next/link';

import { BrandMatchStatusEnum, SilverAdminFilterEnum, SilverCheckStatusEnum } from '@smetka/shared-types';

import { useChainsQuery } from '@/api/queries/admin/admin.queries';
import { useSilverPageQuery } from '@/api/queries/admin/admin-data.queries';
import { useAdminListParams } from '@/hooks/use-admin-list-params/use-admin-list-params.hook';
import { AdminDataList } from '@/components/layouts/admin-data-list/admin-data-list.component';
import type { IAdminListViewProps } from '@/components/layouts/admin-data-list/admin-data-list.types';
import { BaseSelect } from '@/components/inputs/base-select/base-select.component';
import { sizeText, withFixedFilter } from '@/utils/helpers/admin-data.helpers';

const PAGE_SIZE = 50;
const FILTERS = [
  { key: SilverAdminFilterEnum.Unreleased, label: 'Not shown yet' },
  { key: SilverAdminFilterEnum.NoSize, label: 'No size' },
  { key: SilverAdminFilterEnum.NoEnglish, label: 'No English name' },
  { key: SilverAdminFilterEnum.NoBrand, label: 'No brand' },
  { key: SilverAdminFilterEnum.NoCategory, label: 'No category' },
  { key: SilverAdminFilterEnum.NameFlagged, label: 'Name flagged' },
  { key: SilverAdminFilterEnum.EnglishFlagged, label: 'English flagged' },
  { key: SilverAdminFilterEnum.NotInGold, label: 'Not in gold' },
  { key: SilverAdminFilterEnum.CheckFlagged, label: 'Check flagged' },
];

export const SilverAdminList = ({ fixedFilter, title, description }: IAdminListViewProps) => {
  const params = useAdminListParams();
  const chainsQuery = useChainsQuery();
  const chainId = params.get('chain');
  const silverQuery = useSilverPageQuery({
    search: params.query,
    filter: withFixedFilter(params.filter, fixedFilter),
    chainId,
    limit: PAGE_SIZE,
    offset: params.page * PAGE_SIZE,
  });
  const data = silverQuery.data;

  return (
    <AdminDataList
      title={title ?? 'Silver'}
      description={
        description ??
        "Every chain listing, as the pipeline read it. Search any name (Macedonian, English, the chain's own text, the brand) or a barcode or chain code. Open a row to edit it; a name you change loses its review flag."
      }
      searchPlaceholder="Search by any name, barcode or code…"
      filters={FILTERS.filter((f) => f.key !== fixedFilter)}
      filterCounts={data?.filterCounts}
      params={params}
      total={data?.total}
      pageSize={PAGE_SIZE}
      isLoading={silverQuery.isLoading}
      isFetching={silverQuery.isPlaceholderData}
      isEmpty={!data?.items.length}
      toolbar={
        <div className="w-44">
          <BaseSelect
            aria-label="Chain"
            value={chainId ?? ''}
            onChange={(e) => params.set('chain', e.target.value || undefined)}
            options={[{ value: '', label: 'All chains' }, ...(chainsQuery.data ?? []).map((c) => ({ value: c.id, label: c.name }))]}
          />
        </div>
      }
    >
      <div className="overflow-x-auto rounded-lg border border-line">
        <table className="w-full min-w-[56rem] text-left text-sm">
          <thead className="border-b border-line text-xs text-slate">
            <tr>
              <th className="px-3 py-2 font-medium">Chain</th>
              <th className="px-3 py-2 font-medium">Listing / name</th>
              <th className="px-3 py-2 font-medium">Brand</th>
              <th className="px-3 py-2 font-medium">Category</th>
              <th className="px-3 py-2 font-medium">Size</th>
              <th className="px-3 py-2 font-medium">Gold</th>
              <th className="px-3 py-2 font-medium">Check</th>
            </tr>
          </thead>
          <tbody>
            {data?.items.map((row) => (
              <tr key={row.id} className="border-b border-line last:border-0 hover:bg-ink-2/5">
                <td className="whitespace-nowrap px-3 py-2 text-slate">{row.chainName}</td>
                <td className="px-3 py-2">
                  <Link href={`/admin/silver/${row.id}`} className="font-medium text-foreground hover:text-teal hover:underline">
                    {row.canonicalName}
                  </Link>
                  <div className={row.canonicalNameEn ? 'text-xs text-ink-2' : 'text-xs italic text-amber'}>
                    {row.canonicalNameEn ?? 'no English name'}
                    {row.englishReview ? <span className="ml-1.5 text-amber">· flagged</span> : null}
                  </div>
                  <div className="text-xs text-slate">{row.rawString}</div>
                </td>
                <td className="px-3 py-2">{row.brandName ?? <span className="italic text-slate">{row.brandStatus === BrandMatchStatusEnum.Unbranded ? 'no brand' : '—'}</span>}</td>
                <td className="px-3 py-2 text-xs">
                  {row.categoryName ?? <span className="italic text-amber">none</span>}
                  {row.departmentName && row.departmentName !== row.categoryName ? <div className="text-slate">{row.departmentName}</div> : null}
                </td>
                <td className="whitespace-nowrap px-3 py-2">
                  {sizeText(row.sizeValue, row.sizeUnit, row.packageSize) ?? <span className="italic text-amber">none</span>}
                </td>
                <td className="px-3 py-2 text-xs">
                  {row.goldProductId ? (
                    <Link href={`/admin/gold/${row.goldProductId}`} className="text-teal hover:underline">
                      {row.goldName}
                    </Link>
                  ) : (
                    <span className="italic text-slate">not in gold</span>
                  )}
                </td>
                <td className={`whitespace-nowrap px-3 py-2 text-xs ${row.checkStatus === SilverCheckStatusEnum.Flagged ? 'text-danger' : 'text-slate'}`}>
                  {row.checkStatus ?? '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AdminDataList>
  );
};
