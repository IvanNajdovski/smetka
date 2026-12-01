import { IngestProbeEnum, IngestStageStatusEnum } from '@smetka/shared-types';
import type { IIngestStoreProgress, IRunsDayChain } from '@smetka/shared-types';

import { INGEST_JOB_LABELS } from '@/components/cards/ingest-run-card/ingest-run-card.constants';

/** YYYY-MM-DD moved by `days` (calendar math in UTC, no time zone drift) */
export const shiftDay = (day: string, days: number): string => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};

/** "Thu 26 Nov" */
export const formatBoardDay = (day: string): string =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

/** "10:13" Skopje */
export const formatClock = (iso: string): string =>
  new Date(iso).toLocaleTimeString('en-GB', { timeZone: 'Europe/Skopje', hour: '2-digit', minute: '2-digit' });

/** the ingest cell's one line */
export const ingestSummary = (c: IRunsDayChain): string => {
  const at = c.at ? formatClock(c.at) : undefined;
  // working on it now (or waiting to): which run, since when
  if (c.activeRun) {
    const job = INGEST_JOB_LABELS[c.activeRun.job] ?? c.activeRun.job;
    return `${job} · ${c.activeRun.status} since ${formatClock(c.activeRun.startedAt)}`;
  }
  if (c.archiveStatus === null) return 'no ingest';
  if (c.archiveStatus === IngestStageStatusEnum.Skipped) {
    if (c.probe === IngestProbeEnum.NotOut) return `not published yet${at ? ` · polled ${at}` : ''}`;
    if (c.probe === IngestProbeEnum.ProbeFailed) return `probe failed${at ? ` · ${at}` : ''}`;
    return 'not reached';
  }
  // "parsed" only after the archive finished too: a run that died mid-archive
  // can leave an "ok" parse of nothing behind
  if (
    c.archiveStatus === IngestStageStatusEnum.Ok &&
    (c.parseStatus === IngestStageStatusEnum.Ok || c.parseStatus === IngestStageStatusEnum.Skipped)
  ) {
    return [
      `parsed${at ? ` ${at}` : ''}`,
      c.parseRows !== null ? `${c.parseRows.toLocaleString()} rows` : null,
      c.newListings !== null ? `${c.newListings.toLocaleString()} new` : null,
      c.probe === IngestProbeEnum.Deadline ? 'at the 16:00 deadline' : null,
    ]
      .filter(Boolean)
      .join(' · ');
  }
  return `archive ${c.archiveStatus} · parse ${c.parseStatus ?? '—'}${at ? ` · since ${at}` : ''}`;
};

/** "Stores 23 / 81 · 2 failed · 4 downloading" */
export const storeProgressLabel = (p: IIngestStoreProgress): string =>
  [
    `Stores ${p.done} / ${p.total}`,
    p.failed ? `${p.failed} failed` : null,
    p.downloading ? `${p.downloading} downloading` : null,
  ]
    .filter(Boolean)
    .join(' · ');
