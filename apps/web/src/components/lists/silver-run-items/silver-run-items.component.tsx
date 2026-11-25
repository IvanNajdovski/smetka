import { useState } from 'react';

import { useSilverRunItemsQuery } from '@/api/queries/admin/admin.queries';

import { Skeleton } from '@/components/indicators/skeleton/skeleton.component';
import { Pagination } from '@/components/navigation/pagination/pagination.component';

import { SILVER_ITEMS_PAGE_SIZE } from './silver-run-items.constants';
import type { ISilverRunItemsProps } from './silver-run-items.types';

// the silver rows a run created: the raw listing and what it became
export const SilverRunItems = ({ runId }: ISilverRunItemsProps) => {
  const [page, setPage] = useState(0);

  const { data, isLoading, isError } = useSilverRunItemsQuery(runId, page, SILVER_ITEMS_PAGE_SIZE, true);

  if (isLoading) return <Skeleton className="mt-3 h-20 w-full" />;
  if (isError) return <p className="mt-3 text-sm text-danger">Could not load the silver rows.</p>;
  if (!data?.items.length) return <p className="mt-3 text-sm text-slate">No silver rows created in this run.</p>;

  return (
    <div className="mt-3">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-slate">
            <tr>
              <th className="py-1 pr-3 font-normal">Chain</th>
              <th className="py-1 pr-3 font-normal">Raw listing</th>
              <th className="py-1 pr-3 font-normal">Silver name</th>
              <th className="py-1 pr-3 font-normal">Brand</th>
              <th className="py-1 pr-3 font-normal">Variant</th>
              <th className="py-1 pr-3 font-normal">Size</th>
              <th className="py-1 pr-3 font-normal">Category</th>
              <th className="py-1 font-normal">Sale type</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((r) => (
              <tr key={r.silverProductId} className="border-t border-line align-top">
                <td className="py-1.5 pr-3 text-slate">{r.chain}</td>
                <td className="py-1.5 pr-3 font-mono text-xs text-foreground">{r.rawString}</td>
                <td className="py-1.5 pr-3 text-foreground">
                  {r.canonicalName}
                  {r.canonicalNameEn && <span className="block text-xs text-slate">{r.canonicalNameEn}</span>}
                </td>
                <td className="py-1.5 pr-3">
                  {r.brand ? (
                    <span className="text-foreground">{r.brand}</span>
                  ) : (
                    <span className={r.brandStatus === 'undetermined' ? 'text-amber' : 'text-slate'}>{r.brandStatus}</span>
                  )}
                </td>
                <td className="py-1.5 pr-3 text-foreground">{[r.variant, r.packaging].filter(Boolean).join(', ') || '–'}</td>
                <td className="py-1.5 pr-3 text-foreground">{r.sizeValue !== null ? `${r.sizeValue} ${r.sizeUnit ?? ''}` : '–'}</td>
                <td className="py-1.5 pr-3">
                  {r.category ? <span className="text-foreground">{r.category}</span> : <span className="text-amber">none</span>}
                </td>
                <td className="py-1.5 text-slate">{r.saleType ?? '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data?.total ? (
        <div className="mt-3">
          <Pagination page={page} pageSize={SILVER_ITEMS_PAGE_SIZE} total={data.total} onChange={setPage} />
        </div>
      ) : null}
    </div>
  );
};
