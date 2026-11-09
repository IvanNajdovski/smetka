'use client';

import { useState } from 'react';

import { useGoldRunsQuery, useIngestRunsQuery, useSilverRunsQuery } from '@/api/queries/admin/admin.queries';

import type { IngestJobEnum } from '@smetka/shared-types';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { GoldRunCard } from '@/components/cards/gold-run-card/gold-run-card.component';
import { IngestRunCard } from '@/components/cards/ingest-run-card/ingest-run-card.component';
import { SilverRunCard } from '@/components/cards/silver-run-card/silver-run-card.component';
import { Skeleton } from '@/components/indicators/skeleton/skeleton.component';
import { AdminShell } from '@/components/layouts/admin-shell/admin-shell.component';

import { INGEST_JOB_FILTERS, RUNS_PAGE_SIZE, RUNS_TABS } from './runs.constants';
import type { TRunsTab } from './runs.constants';

// What the scheduled pipeline did, newest first: one tab per run table
// (ingest_runs, silver_runs, gold_runs). Read-only; refreshes every 30 s.
const RunsPage = () => {
  const [tab, setTab] = useState<TRunsTab>('ingest');
  const [page, setPage] = useState<Record<TRunsTab, number>>({ ingest: 0, silver: 0, gold: 0 });
  const [job, setJob] = useState<IngestJobEnum | undefined>(undefined);
  const [activeOnly, setActiveOnly] = useState(true);

  const ingestQuery = useIngestRunsQuery(page.ingest, RUNS_PAGE_SIZE, job, activeOnly);
  const silverQuery = useSilverRunsQuery(page.silver, RUNS_PAGE_SIZE);
  const goldQuery = useGoldRunsQuery(page.gold, RUNS_PAGE_SIZE);

  const activeQuery = { ingest: ingestQuery, silver: silverQuery, gold: goldQuery }[tab];
  const activeHint = RUNS_TABS.find((t) => t.tab === tab)?.hint;
  const rowCount = activeQuery.data?.length ?? 0;

  const movePage = (delta: number) => setPage((prev) => ({ ...prev, [tab]: Math.max(0, prev[tab] + delta) }));
  const resetIngestPage = () => setPage((prev) => ({ ...prev, ingest: 0 }));

  const pillClass = (active: boolean) =>
    `rounded-full border px-3 py-1 text-sm transition-colors ${
      active ? 'border-foreground bg-foreground text-background' : 'border-ink-2/15 text-foreground hover:border-ink-2/40'
    }`;

  return (
    <AdminShell title="Runs" wide>
      <div className="mb-6">
        <h1 className="text-lg font-semibold text-foreground">Pipeline runs</h1>
        <p className="mt-1 text-sm text-slate">What the scheduled ingest, silver and gold jobs did, newest first.</p>
      </div>

      <div className="mb-6 space-y-3">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Run kind">
          {RUNS_TABS.map((t) => (
            <button key={t.tab} type="button" className={pillClass(tab === t.tab)} onClick={() => setTab(t.tab)}>
              {t.label}
            </button>
          ))}
        </div>
        {activeHint && <p className="text-sm text-slate">{activeHint}</p>}
        {tab === 'ingest' && (
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Ingest job">
            {INGEST_JOB_FILTERS.map((f) => (
              <button
                key={f.label}
                type="button"
                className={pillClass(job === f.job)}
                onClick={() => {
                  setJob(f.job);
                  resetIngestPage();
                }}
              >
                {f.label}
              </button>
            ))}
            <label className="ml-2 flex items-center gap-2 text-sm text-foreground">
              <input
                type="checkbox"
                checked={activeOnly}
                onChange={(e) => {
                  setActiveOnly(e.target.checked);
                  resetIngestPage();
                }}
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
      {!activeQuery.isLoading && rowCount === 0 && <p className="text-sm text-slate">No runs recorded yet.</p>}

      <div className="space-y-3">
        {tab === 'ingest' && ingestQuery.data?.map((run) => <IngestRunCard key={run.id} run={run} />)}
        {tab === 'silver' && silverQuery.data?.map((run) => <SilverRunCard key={run.id} run={run} />)}
        {tab === 'gold' && goldQuery.data?.map((run) => <GoldRunCard key={run.id} run={run} />)}
      </div>

      {(page[tab] > 0 || rowCount === RUNS_PAGE_SIZE) && (
        <div className="mt-6 flex items-center gap-3">
          <ActionButton variant="neutral" onClick={() => movePage(-1)} disabled={page[tab] === 0}>
            Newer
          </ActionButton>
          <ActionButton variant="neutral" onClick={() => movePage(1)} disabled={rowCount < RUNS_PAGE_SIZE}>
            Older
          </ActionButton>
          <span className="text-sm text-slate">Page {page[tab] + 1}</span>
        </div>
      )}
    </AdminShell>
  );
};

export default RunsPage;
