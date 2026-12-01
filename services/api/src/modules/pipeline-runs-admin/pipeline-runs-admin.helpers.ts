import { IngestProbeEnum, IngestStageStatusEnum, RunsDayStateEnum } from '@smetka/shared-types';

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
