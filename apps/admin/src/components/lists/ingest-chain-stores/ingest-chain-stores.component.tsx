'use client';

import { useMemo } from 'react';

import { useIngestChainStoresQuery } from '@/api/queries/admin/admin.queries';
import { Skeleton } from '@smetka/ui';

import { STORE_STATE_ORDER, STORE_STATE_STYLES } from './ingest-chain-stores.constants';
import type { IIngestChainStoresProps } from './ingest-chain-stores.types';

// One chain's stores in one ingest run, under its day-board row: each store's
// download (pages done of total, failed pages) and whether its price list for
// the day is parsed. Failed and still-downloading stores first.
export const IngestChainStores = ({ runId, chain, live }: IIngestChainStoresProps) => {
  const { data, isLoading, isError } = useIngestChainStoresQuery(runId, chain, live);

  const counts = useMemo(() => {
    const out = new Map<string, number>();
    for (const s of data ?? []) out.set(s.state, (out.get(s.state) ?? 0) + 1);
    return out;
  }, [data]);
  const parsed = (data ?? []).filter((s) => s.parsed).length;

  if (isLoading) return <Skeleton className="h-16 w-full" />;
  if (isError) return <p className="text-sm text-danger">Could not load the stores.</p>;
  if (!data?.length) return <p className="text-sm text-slate">No store list for this run yet.</p>;

  return (
    <div>
      <div className="mb-2 flex flex-wrap gap-2 text-xs">
        {STORE_STATE_ORDER.filter((s) => counts.get(s)).map((s) => (
          <span key={s} className={`rounded-chip border px-2 py-0.5 ${STORE_STATE_STYLES[s].className}`}>
            {counts.get(s)} {STORE_STATE_STYLES[s].label.toLowerCase()}
          </span>
        ))}
        <span className="rounded-chip border border-line px-2 py-0.5 text-slate">
          {parsed} of {data.length} parsed
        </span>
      </div>
      <ul className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2 lg:grid-cols-3">
        {data.map((s) => {
          const style = STORE_STATE_STYLES[s.state];
          return (
            <li key={s.externalId} className="flex min-w-0 items-center gap-2">
              <span className={`shrink-0 rounded-chip border px-1.5 text-[11px] ${style.className}`}>{style.label}</span>
              <span className="min-w-0 flex-1 truncate text-foreground" title={s.name ?? s.externalId}>
                {s.name ?? `Store ${s.externalId}`}
                {s.town ? <span className="text-slate"> · {s.town}</span> : null}
              </span>
              <span className="shrink-0 text-xs tabular-nums text-slate">
                {s.pagesDone}/{s.pagesTotal}
                {s.pagesFailed ? <span className="text-danger"> · {s.pagesFailed} failed</span> : null}
                {s.parsed ? <span className="text-teal"> · parsed</span> : null}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
};
