'use client';

import { Suspense, useMemo } from 'react';

import { useChainsQuery, useGoldRunsQuery, useIngestRunsQuery, useSilverRunsQuery } from '@/api/queries/admin/admin.queries';
import type { IRunsFilters } from '@/api/queries/admin/admin.queries';

import type { IngestJobEnum } from '@smetka/shared-types';
import { GoldRunCard } from '@/components/cards/gold-run-card/gold-run-card.component';
import { IngestRunCard } from '@/components/cards/ingest-run-card/ingest-run-card.component';
import { SilverRunCard } from '@/components/cards/silver-run-card/silver-run-card.component';
import { Skeleton } from '@smetka/ui';
import { BaseSelect } from '@/components/inputs/base-select/base-select.component';
import { AdminShell } from '@/components/layouts/admin-shell/admin-shell.component';
import { RunsDayBoard } from '@/components/lists/runs-day-board/runs-day-board.component';
import { Pagination } from '@/components/navigation/pagination/pagination.component';
import { useAdminListParams } from '@/hooks/use-admin-list-params/use-admin-list-params.hook';
import { usePageClamp } from '@/hooks/use-page-clamp/use-page-clamp.hook';

import { INGEST_JOB_FILTERS, RUNS_PAGE_SIZE, RUNS_TABS } from './runs.constants';
import type { TRunsTab } from './runs.constants';

// What the pipeline did: the day board per chain on top, then one tab per
// run table (ingest_runs, silver_runs, gold_runs), newest first. The day,
// tab, chain, Failed only and page live in the URL. Read-only; refreshes
// every 30 s.
const RunsContent = () => {
  const list = useAdminListParams();

  const urlTab = list.get('tab') as TRunsTab | undefined;
  const tab: TRunsTab = urlTab && RUNS_TABS.some((t) => t.tab === urlTab) ? urlTab : 'ingest';
  const chain = list.get('chain');
  const failedOnly = list.get('failed') === '1';
  const job = list.get('job') as IngestJobEnum | undefined;
  // polls that found nothing are hidden unless asked for
  const activeOnly = list.get('polls') !== 'all';
  const day = list.get('day');
  const page = list.page;

  const { data: chains } = useChainsQuery();
  const filters = useMemo<IRunsFilters>(() => ({ chain, failedOnly, job, activeOnly }), [chain, failedOnly, job, activeOnly]);
  const ingestQuery = useIngestRunsQuery(tab === 'ingest' ? page : 0, RUNS_PAGE_SIZE, filters, tab === 'ingest');
  const silverQuery = useSilverRunsQuery(tab === 'silver' ? page : 0, RUNS_PAGE_SIZE, filters, tab === 'silver');
  const goldQuery = useGoldRunsQuery(tab === 'gold' ? page : 0, RUNS_PAGE_SIZE, filters, tab === 'gold');

  const activeQuery = { ingest: ingestQuery, silver: silverQuery, gold: goldQuery }[tab];
  const activeHint = RUNS_TABS.find((t) => t.tab === tab)?.hint;
  const rowCount = activeQuery.data?.items.length ?? 0;
  const total = activeQuery.data?.total;

  usePageClamp(page, RUNS_PAGE_SIZE, total, list.setPage);

  const pillClass = (active: boolean) =>
    `rounded-chip border px-3 py-1 text-sm transition-colors ${
      active ? 'border-foreground bg-foreground text-background' : 'border-line text-foreground hover:border-ink-2/40'
    }`;

  return (
    <AdminShell title="Runs" wide>
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-foreground">Pipeline runs</h1>
        <p className="mt-1 text-sm text-slate">Where each chain stands today, then what the ingest, silver and gold jobs did, newest first.</p>
      </div>

      <RunsDayBoard
        day={day}
        onDayChange={(next) => list.update({ day: next }, false)}
        chain={chain}
        onPickChain={(next) => list.set('chain', next)}
      />

      <div className="mb-6 space-y-3">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Run kind">
          {RUNS_TABS.map((t) => (
            <button
              key={t.tab}
              type="button"
              className={pillClass(tab === t.tab)}
              onClick={() => list.set('tab', t.tab === 'ingest' ? undefined : t.tab)}
            >
              {t.label}
            </button>
          ))}
        </div>
        {activeHint && <p className="text-sm text-slate">{activeHint}</p>}
        <div className="flex flex-wrap items-center gap-3">
          <div className="w-full sm:w-56">
            <BaseSelect
              aria-label="Chain"
              value={chain ?? ''}
              onChange={(e) => list.set('chain', e.target.value || undefined)}
              options={[{ value: '', label: 'All chains' }, ...(chains ?? []).map((c) => ({ value: c.slug, label: c.name }))]}
            />
          </div>
          <label className="flex items-center gap-2 text-sm text-foreground">
            <input type="checkbox" checked={failedOnly} onChange={(e) => list.set('failed', e.target.checked ? '1' : undefined)} />
            Failed only
          </label>
        </div>
        {tab === 'ingest' && (
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Ingest job">
            {INGEST_JOB_FILTERS.map((f) => (
              <button key={f.label} type="button" className={pillClass(job === f.job)} onClick={() => list.set('job', f.job)}>
                {f.label}
              </button>
            ))}
            <label className="ml-2 flex items-center gap-2 text-sm text-foreground">
              <input
                type="checkbox"
                checked={activeOnly}
                onChange={(e) => list.set('polls', e.target.checked ? undefined : 'all')}
              />
              Hide polls with nothing new
            </label>
          </div>
        )}
      </div>

      {activeQuery.isLoading && (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      )}
      {activeQuery.isError && <p className="text-sm text-danger">Could not load the runs.</p>}
      {!activeQuery.isLoading && rowCount === 0 && (
        <p className="text-sm text-slate">{chain || failedOnly ? 'No runs match these filters.' : 'No runs recorded yet.'}</p>
      )}

      <div className={`space-y-3 ${activeQuery.isFetching && !activeQuery.isLoading ? 'opacity-80' : ''}`}>
        {tab === 'ingest' && ingestQuery.data?.items.map((run) => <IngestRunCard key={run.id} run={run} />)}
        {tab === 'silver' && silverQuery.data?.items.map((run) => <SilverRunCard key={run.id} run={run} />)}
        {tab === 'gold' && goldQuery.data?.items.map((run) => <GoldRunCard key={run.id} run={run} />)}
      </div>

      {total ? (
        <div className="mt-6 pb-10">
          <Pagination page={page} pageSize={RUNS_PAGE_SIZE} total={total} onChange={list.setPage} />
        </div>
      ) : null}
    </AdminShell>
  );
};

// useSearchParams needs a Suspense boundary
const RunsPage = () => (
  <Suspense>
    <RunsContent />
  </Suspense>
);

export default RunsPage;
