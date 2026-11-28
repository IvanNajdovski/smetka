'use client';

import { Suspense, useMemo } from 'react';

import { useChainsQuery, useRunsQuery } from '@/api/queries/admin/admin.queries';
import type { IRunsFilters } from '@/api/queries/admin/admin.queries';

import { IngestJobEnum, PipelineRunKindEnum } from '@smetka/shared-types';
import { GoldRunCard } from '@/components/cards/gold-run-card/gold-run-card.component';
import { IngestRunCard } from '@/components/cards/ingest-run-card/ingest-run-card.component';
import { SilverRunCard } from '@/components/cards/silver-run-card/silver-run-card.component';
import { Skeleton } from '@smetka/ui';
import { BaseMultiSelect } from '@/components/inputs/base-multi-select/base-multi-select.component';
import { BaseSelect } from '@/components/inputs/base-select/base-select.component';
import { AdminShell } from '@/components/layouts/admin-shell/admin-shell.component';
import { RunsDayBoard } from '@/components/lists/runs-day-board/runs-day-board.component';
import { Pagination } from '@/components/navigation/pagination/pagination.component';
import { useAdminListParams } from '@/hooks/use-admin-list-params/use-admin-list-params.hook';
import { usePageClamp } from '@/hooks/use-page-clamp/use-page-clamp.hook';

import { INGEST_JOB_OPTIONS, RUN_KIND_OPTIONS, RUNS_PAGE_SIZE } from './runs.constants';

const JOBS = Object.values(IngestJobEnum) as string[];

// What the pipeline did: the filters on top (run kinds, chain, ingest job,
// Failed only), the day board per chain, then every matching run of the
// picked kinds (all by default) in one list, newest first, paged in SQL. The
// filters, day and page live in the URL. Read-only; refreshes every 30 s.
const RunsContent = () => {
  const list = useAdminListParams();

  // `kinds` in the URL: a comma list; left out = all
  const kinds = (list.get('kinds') ?? '').split(',').filter((k) => RUN_KIND_OPTIONS.some((o) => o.value === k));
  const withIngest = kinds.length === 0 || kinds.includes(PipelineRunKindEnum.Ingest);
  const chain = list.get('chain');
  const failedOnly = list.get('failed') === '1';
  const urlJob = list.get('job');
  const job = withIngest && urlJob && JOBS.includes(urlJob) ? (urlJob as IngestJobEnum) : undefined;
  // polls that found nothing are hidden unless asked for
  const activeOnly = list.get('polls') !== 'all';
  const day = list.get('day');
  const page = list.page;

  const { data: chains } = useChainsQuery();
  const filters = useMemo<IRunsFilters>(() => ({ chain, failedOnly, job, activeOnly }), [chain, failedOnly, job, activeOnly]);
  const activeQuery = useRunsQuery(page, RUNS_PAGE_SIZE, filters, kinds);
  const hint = kinds.length === 1 ? RUN_KIND_OPTIONS.find((o) => o.value === kinds[0])?.hint : undefined;
  const rowCount = activeQuery.data?.items.length ?? 0;
  const total = activeQuery.data?.total;

  usePageClamp(page, RUNS_PAGE_SIZE, total, list.setPage);

  return (
    <AdminShell title="Runs" wide>
      <div className="mb-4">
        <h1 className="text-xl font-semibold text-foreground">Pipeline runs</h1>
        <p className="mt-1 text-sm text-slate">Where each chain stands today, then what the ingest, silver and gold jobs did, newest first.</p>
      </div>

      <div className="mb-6 space-y-2">
        <div className="flex flex-wrap items-center gap-3">
          <BaseMultiSelect
            aria-label="Run kinds"
            className="w-full sm:w-48"
            allLabel="All runs"
            options={RUN_KIND_OPTIONS}
            value={kinds}
            onChange={(next) => list.set('kinds', next.join(',') || undefined)}
          />
          <div className="w-full sm:w-56">
            <BaseSelect
              aria-label="Chain"
              value={chain ?? ''}
              onChange={(e) => list.set('chain', e.target.value || undefined)}
              options={[{ value: '', label: 'All chains' }, ...(chains ?? []).map((c) => ({ value: c.slug, label: c.name }))]}
            />
          </div>
          {withIngest && (
            <div className="w-full sm:w-48">
              <BaseSelect
                aria-label="Ingest job"
                value={job ?? ''}
                onChange={(e) => list.set('job', e.target.value || undefined)}
                options={INGEST_JOB_OPTIONS}
              />
            </div>
          )}
          <label className="flex items-center gap-2 text-sm text-foreground">
            <input type="checkbox" checked={failedOnly} onChange={(e) => list.set('failed', e.target.checked ? '1' : undefined)} />
            Failed only
          </label>
          {withIngest && (
            <label className="flex items-center gap-2 text-sm text-foreground">
              <input type="checkbox" checked={activeOnly} onChange={(e) => list.set('polls', e.target.checked ? undefined : 'all')} />
              Hide polls with nothing new
            </label>
          )}
        </div>
        {hint && <p className="text-sm text-slate">{hint}</p>}
      </div>

      <RunsDayBoard
        day={day}
        onDayChange={(next) => list.update({ day: next }, false)}
        chain={chain}
        onPickChain={(next) => list.set('chain', next)}
      />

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
        {activeQuery.data?.items.map((e) =>
          e.kind === PipelineRunKindEnum.Ingest ? (
            <IngestRunCard key={e.run.id} run={e.run} />
          ) : e.kind === PipelineRunKindEnum.Silver ? (
            <SilverRunCard key={e.run.id} run={e.run} />
          ) : (
            <GoldRunCard key={e.run.id} run={e.run} />
          ),
        )}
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
