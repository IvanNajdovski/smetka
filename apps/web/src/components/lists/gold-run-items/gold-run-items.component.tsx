import { useState } from 'react';

import { useGoldRunItemsQuery } from '@/api/queries/admin/admin.queries';

import type { GoldRunItemKindEnum } from '@smetka/shared-types';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { Skeleton } from '@/components/indicators/skeleton/skeleton.component';

import { GOLD_ITEMS_PAGE_SIZE, GOLD_KIND_FILTERS, GOLD_KIND_LABELS } from './gold-run-items.constants';
import type { IGoldRunItemsProps } from './gold-run-items.types';

// the silver products a gold run put into gold, or moved between gold
// products, grouped by gold product name
export const GoldRunItems = ({ runId }: IGoldRunItemsProps) => {
  const [page, setPage] = useState(0);
  const [kind, setKind] = useState<GoldRunItemKindEnum | undefined>(undefined);

  const { data, isLoading, isError } = useGoldRunItemsQuery(runId, page, GOLD_ITEMS_PAGE_SIZE, kind, true);

  const pillClass = (active: boolean) =>
    `rounded-full border px-2.5 py-0.5 text-xs transition-colors ${
      active ? 'border-foreground bg-foreground text-background' : 'border-ink-2/15 text-foreground hover:border-ink-2/40'
    }`;

  return (
    <div className="mt-3">
      <div className="mb-2 flex flex-wrap gap-2" role="group" aria-label="Link kind">
        {GOLD_KIND_FILTERS.map((f) => (
          <button
            key={f.label}
            type="button"
            className={pillClass(kind === f.kind)}
            onClick={() => {
              setKind(f.kind);
              setPage(0);
            }}
          >
            {f.label}
          </button>
        ))}
      </div>
      {isLoading && <Skeleton className="h-20 w-full" />}
      {isError && <p className="text-sm text-danger">Could not load the gold links.</p>}
      {data && data.length === 0 && <p className="text-sm text-slate">Nothing of this kind in this run.</p>}
      {data && data.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-slate">
              <tr>
                <th className="py-1 pr-3 font-normal">Gold product</th>
                <th className="py-1 pr-3 font-normal">Chain</th>
                <th className="py-1 pr-3 font-normal">Silver product</th>
                <th className="py-1 pr-3 font-normal">How</th>
                <th className="py-1 font-normal">From</th>
              </tr>
            </thead>
            <tbody>
              {data.map((r) => (
                <tr key={r.silverProductId} className="border-t border-ink-2/10 align-top">
                  <td className="py-1.5 pr-3 text-foreground">
                    {r.goldName}
                    <span className="block text-xs text-slate">
                      {r.goldChains} chain{r.goldChains === 1 ? '' : 's'}
                    </span>
                  </td>
                  <td className="py-1.5 pr-3 text-slate">{r.chain}</td>
                  <td className="py-1.5 pr-3 text-foreground">
                    {r.silverName}
                    <span className="block font-mono text-xs text-slate">{r.rawString}</span>
                  </td>
                  <td className={`py-1.5 pr-3 ${GOLD_KIND_LABELS[r.kind]?.className}`}>{GOLD_KIND_LABELS[r.kind]?.label}</td>
                  <td className="py-1.5 text-slate">
                    {r.previousGoldProductId ? (r.previousGoldName ?? 'merged away') : '–'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && (page > 0 || data.length === GOLD_ITEMS_PAGE_SIZE) && (
        <div className="mt-2 flex items-center gap-3">
          <ActionButton variant="neutral" onClick={() => setPage((p) => p - 1)} disabled={page === 0}>
            Previous
          </ActionButton>
          <ActionButton variant="neutral" onClick={() => setPage((p) => p + 1)} disabled={data.length < GOLD_ITEMS_PAGE_SIZE}>
            Next
          </ActionButton>
          <span className="text-xs text-slate">Page {page + 1}</span>
        </div>
      )}
    </div>
  );
};
