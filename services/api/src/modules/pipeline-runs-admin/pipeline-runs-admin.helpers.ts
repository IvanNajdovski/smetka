import { IngestProbeEnum, IngestStageStatusEnum, IngestStoreStateEnum, PipelineRunStatusEnum, RunsDayStateEnum } from '@smetka/shared-types';
import type { IIngestStoreProgress } from '@smetka/shared-types';

export interface IDayStateInput {
  probe: IngestProbeEnum | null;
  archiveStatus: IngestStageStatusEnum | null;
  parseStatus: IngestStageStatusEnum | null;
  /** the ingest run holding that row is still running */
  runRunning: boolean;
  waitingForSilver: number;
  waitingForGold: number;
}

const BROKEN = [IngestStageStatusEnum.Failed, IngestStageStatusEnum.Interrupted];

/** one chain's state on the Runs day board, from its ingest row and its rows waiting */
export const dayState = (c: IDayStateInput): RunsDayStateEnum => {
  if (c.archiveStatus === null) return RunsDayStateEnum.Missing;
  if (c.archiveStatus === IngestStageStatusEnum.Skipped) {
    if (c.probe === IngestProbeEnum.ProbeFailed) return RunsDayStateEnum.Failed;
    if (c.probe === IngestProbeEnum.NotOut) return RunsDayStateEnum.NotOut;
    // skipped without a probe: a run that never reached it
    return c.runRunning ? RunsDayStateEnum.Running : RunsDayStateEnum.Missing;
  }
  if (BROKEN.includes(c.archiveStatus) || (c.parseStatus !== null && BROKEN.includes(c.parseStatus))) {
    return RunsDayStateEnum.Failed;
  }
  // archive or parse still pending/running: fine while the run runs, a failure
  // once it ended (an archive left "running" with an "ok" parse of nothing
  // read as Done before)
  const unfinished = (s: IngestStageStatusEnum | null) =>
    s !== IngestStageStatusEnum.Ok && s !== IngestStageStatusEnum.Skipped;
  if (unfinished(c.archiveStatus) || unfinished(c.parseStatus)) {
    // pending or running: a run that ended without parsing it failed it
    return c.runRunning ? RunsDayStateEnum.Running : RunsDayStateEnum.Failed;
  }
  return c.waitingForSilver > 0 || c.waitingForGold > 0 ? RunsDayStateEnum.RowsWaiting : RunsDayStateEnum.Done;
};

/** an ingest run's status as shown: a 'failed' one whose chains all finished,
 *  some in and some failed, came in partly. A chain left pending, running or
 *  interrupted means the script itself broke: still failed. */
export const ingestRunStatus = (
  status: PipelineRunStatusEnum,
  chains: { archiveStatus: string; parseStatus: string }[],
): PipelineRunStatusEnum => {
  if (status !== PipelineRunStatusEnum.Failed) return status;
  const { Ok, Failed, Skipped } = IngestStageStatusEnum;
  let good = 0;
  let failed = 0;
  for (const c of chains) {
    if (c.archiveStatus === Failed || c.parseStatus === Failed) failed += 1;
    else if (c.archiveStatus === Ok && (c.parseStatus === Ok || c.parseStatus === Skipped)) good += 1;
    else if (c.archiveStatus !== Skipped) return status;
  }
  return good && failed ? PipelineRunStatusEnum.Partial : status;
};

/** archiver.py's [done, total, failed] pages of one store -> its state */
export const storeState = ([done, total, failed]: [number, number, number]): IngestStoreStateEnum => {
  if (done + failed >= total) return failed ? IngestStoreStateEnum.Failed : IngestStoreStateEnum.Done;
  return done + failed > 0 ? IngestStoreStateEnum.Downloading : IngestStoreStateEnum.Pending;
};

/** ingest_run_chains.archive_progress -> the day board's counts */
export const summarizeProgress = (
  progress: Record<string, [number, number, number]> | null,
): IIngestStoreProgress | null => {
  if (!progress) return null;
  const out: IIngestStoreProgress = { total: 0, done: 0, downloading: 0, pending: 0, failed: 0, pagesDone: 0, pagesTotal: 0 };
  for (const counts of Object.values(progress)) {
    out.total += 1;
    out[storeState(counts)] += 1;
    out.pagesDone += counts[0];
    out.pagesTotal += counts[1];
  }
  return out.total ? out : null;
};
