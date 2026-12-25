'use client';

import { Fragment, useMemo, useState } from 'react';

import { useRunsDayQuery } from '@/api/queries/admin/admin.queries';

import { IngestStageStatusEnum, PipelineRunStatusEnum, RunsDayStateEnum } from '@smetka/shared-types';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { ListAgeWarning } from '@/components/indicators/list-age-warning/list-age-warning.component';
import { RunStatusBadge } from '@/components/indicators/run-status-badge/run-status-badge.component';
import { Skeleton } from '@smetka/ui';
import { IngestStatusLegend } from '@/components/indicators/ingest-status-legend/ingest-status-legend.component';
import { formatRunDuration } from '@/utils/helpers/run-time.helpers';
import { IngestChainStores } from '@/components/lists/ingest-chain-stores/ingest-chain-stores.component';

import { DAY_STATE_ORDER, DAY_STATE_STYLES } from './runs-day-board.constants';
import { formatBoardDay, formatClock, ingestSummary, shiftDay, storeProgressLabel } from './runs-day-board.helpers';
import type { IRunsDayBoardProps } from './runs-day-board.types';

// One day of the pipeline per chain, top of the Runs page: its import (the
// run that did the work, else the latest poll), what silver and gold made of
// its new listings, and the evening run across chains. Failed and missing
// chains are tinted; a chain's name filters the run lists below.
export const RunsDayBoard = ({ day, onDayChange, chain, onPickChain }: IRunsDayBoardProps) => {
  const { data, isLoading, isError, isFetching } = useRunsDayQuery(day);
  // the chain whose store list is open under its row
  const [openStores, setOpenStores] = useState<string>();

  const counts = useMemo(() => {
    const out = new Map<RunsDayStateEnum, number>();
    for (const c of data?.chains ?? []) out.set(c.state, (out.get(c.state) ?? 0) + 1);
    return out;
  }, [data]);
  const shown = data?.day;
  // what the evening run waits for: the 11:00 run (its chains included) and the chains not out yet
  const waitingFor = [
    ...(data && !data.runDailyFinished ? ['the 11:00 run'] : []),
    ...(data?.chains ?? []).filter((c) => c.state === RunsDayStateEnum.NotOut).map((c) => c.chainName),
  ];
  const evening = data?.evening;

  return (
    <section className="mb-8 rounded-lg border border-line p-4" aria-label="Day board">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-base font-semibold text-foreground">
          {day ? 'Day' : 'Today'}
          {shown ? <span className="ml-2 font-normal text-slate">{formatBoardDay(shown)}</span> : null}
        </h2>
        <div className="flex gap-1">
          <ActionButton variant="neutral" onClick={() => shown && onDayChange(shiftDay(shown, -1))} disabled={!shown}>
            ‹ Earlier
          </ActionButton>
          <ActionButton
            variant="neutral"
            onClick={() => shown && onDayChange(shiftDay(shown, 1))}
            disabled={!shown || !day}
          >
            Later ›
          </ActionButton>
          {day ? (
            <ActionButton variant="neutral" onClick={() => onDayChange(undefined)}>
              Today
            </ActionButton>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          {DAY_STATE_ORDER.filter((s) => counts.get(s)).map((s) => (
            <span key={s} className={`rounded-chip border px-2 py-0.5 ${DAY_STATE_STYLES[s].className}`}>
              {counts.get(s)} {DAY_STATE_STYLES[s].label.toLowerCase()}
            </span>
          ))}
        </div>
      </div>

      {data ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="font-medium text-foreground">Evening gold run</span>
          {evening ? (
            <>
              <RunStatusBadge status={evening.status} />
              <span className="text-slate">
                started {formatClock(evening.startedAt)} · {formatRunDuration(evening.startedAt, evening.finishedAt)}
                {evening.status === PipelineRunStatusEnum.Running && evening.steps.length
                  ? ` · now: ${evening.steps.at(-1)?.step}`
                  : ''}
              </span>
            </>
          ) : (
            <span className="text-slate">
              not started ·{' '}
              {waitingFor.length
                ? `waiting for ${waitingFor.join(', ')} (17:00 at the latest)`
                : 'starts once every chain is in, 17:00 at the latest'}
            </span>
          )}
        </div>
      ) : null}

      {isLoading ? (
        <div className="mt-4 space-y-2">
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
        </div>
      ) : isError ? (
        <p className="mt-4 text-sm text-danger">Could not load the day board.</p>
      ) : (
        <div className={`mt-4 overflow-x-auto ${isFetching ? 'opacity-60 transition-opacity' : 'transition-opacity'}`}>
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-slate">
              <tr className="border-b border-line">
                <th className="px-2 py-1.5 font-medium">Chain</th>
                <th className="px-2 py-1.5 font-medium">State</th>
                <th className="px-2 py-1.5 font-medium">Ingest</th>
                <th className="px-2 py-1.5 text-right font-medium">Silver built</th>
                <th className="px-2 py-1.5 text-right font-medium">No silver</th>
                <th className="px-2 py-1.5 text-right font-medium">Into gold</th>
                <th className="px-2 py-1.5 text-right font-medium">No gold</th>
              </tr>
            </thead>
            <tbody>
              {(data?.chains ?? []).map((c) => {
                const style = DAY_STATE_STYLES[c.state];
                const picked = chain === c.chain;
                const storesOpen = openStores === c.chain && c.runId !== null;
                return (
                  <Fragment key={c.chain}>
                  <tr className={`border-b border-line align-top last:border-0 ${style.row ?? ''}`}>
                    <td className="px-2 py-1.5">
                      <button
                        type="button"
                        onClick={() => onPickChain(picked ? undefined : c.chain)}
                        className={`text-left hover:text-teal hover:underline ${picked ? 'font-semibold text-teal' : 'text-foreground'}`}
                        title={picked ? 'Show every chain below' : 'Show only this chain’s runs below'}
                      >
                        {c.chainName}
                      </button>
                    </td>
                    <td className="px-2 py-1.5">
                      <span title={style.hint} className={`inline-flex cursor-help whitespace-nowrap rounded-chip border px-2 py-0.5 text-xs font-medium ${style.className}`}>
                        {style.label}
                      </span>
                    </td>
                    <td className="px-2 py-1.5 text-slate">
                      {ingestSummary(c)}
                      {c.listWarning ? <div className="mt-0.5"><ListAgeWarning warning={c.listWarning} /></div> : null}
                      {c.error ? <div className="mt-0.5 break-words text-xs text-danger">{c.error}</div> : null}
                      {c.runId && c.storeProgress ? (
                        <button
                          type="button"
                          onClick={() => setOpenStores(storesOpen ? undefined : c.chain)}
                          aria-expanded={storesOpen}
                          className="mt-0.5 block text-xs font-medium text-teal hover:underline"
                        >
                          {storesOpen ? '▾' : '▸'} {storeProgressLabel(c.storeProgress)}
                        </button>
                      ) : null}
                    </td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-foreground">{c.silverCreated.toLocaleString()}</td>
                    <td className={`px-2 py-1.5 text-right tabular-nums ${c.waitingForSilver ? 'text-amber' : 'text-slate'}`}>
                      {c.waitingForSilver.toLocaleString()}
                    </td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-foreground">{c.goldLinked.toLocaleString()}</td>
                    <td className={`px-2 py-1.5 text-right tabular-nums ${c.waitingForGold ? 'text-amber' : 'text-slate'}`}>
                      {c.waitingForGold.toLocaleString()}
                    </td>
                  </tr>
                  {storesOpen && c.runId ? (
                    <tr className="border-b border-line">
                      <td colSpan={7} className="bg-background px-2 py-3">
                        <IngestChainStores
                          runId={c.runId}
                          chain={c.chain}
                          live={c.activeRun !== null || c.archiveStatus === IngestStageStatusEnum.Running}
                        />
                      </td>
                    </tr>
                  ) : null}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-slate">
            No silver: listings first seen that day without a silver row. No gold: in-scope silver built that day not in gold
            yet; before the evening run that’s normal (a chain’s own sync skips while gold is busy).
          </p>
        </div>
      )}
      <IngestStatusLegend className="mt-4" />
    </section>
  );
};
