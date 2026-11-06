/** The /admin/runs page: one table per kind of pipeline run
 *  (ingest_runs, silver_runs, gold_runs; migration 0049). */

export enum PipelineRunStatusEnum {
  Running = 'running',
  Ok = 'ok',
  Failed = 'failed',
  /** silver only: a daily LLM quota 429 stopped it, the rest waits */
  Quota = 'quota',
  /** the API restarted while the script ran (it was its child process) */
  Interrupted = 'interrupted',
}

export enum IngestJobEnum {
  PollDaily = 'poll_daily',
  RunDaily = 'run_daily',
  RunRsDaily = 'run_rs_daily',
}

export enum IngestChainOutcomeEnum {
  Ingested = 'ingested',
  ArchiveFailed = 'archive_failed',
  NotOut = 'not_out',
  Already = 'already',
  ProbeFailed = 'probe_failed',
}

/** What one ingest run did with one chain. */
export interface IIngestRunChain {
  chain: string;
  outcome: IngestChainOutcomeEnum;
  /** the chain's own update stamp, when it prints one */
  asOf: string | null;
  /** listings first seen that day (ingested chains only) */
  newListings: number | null;
  error: string | null;
}

export interface IIngestRun {
  id: string;
  job: IngestJobEnum;
  startedAt: string;
  finishedAt: string | null;
  status: PipelineRunStatusEnum;
  exitCode: number | null;
  chains: IIngestRunChain[];
  /** chains archived and parsed (a poll with nothing due has none) */
  ingestedCount: number;
  logFile: string | null;
}

export interface ISilverRun {
  id: string;
  ingestRunId: string | null;
  day: string;
  untilDay: string | null;
  startedAt: string;
  finishedAt: string | null;
  status: PipelineRunStatusEnum;
  /** listings without silver when the run started */
  listingsFound: number;
  perChain: Record<string, number>;
  silverCreated: number;
  pricesLinked: number;
  stillWithout: number;
  /** chains a daily quota stop left for a later run */
  chainsLeft: string[];
  errors: string[];
  reportFile: string | null;
}

export interface IGoldRunStep {
  step: string;
  startedAt: string;
}

export interface IGoldRun {
  id: string;
  startedAt: string;
  finishedAt: string | null;
  status: PipelineRunStatusEnum;
  exitCode: number | null;
  steps: IGoldRunStep[];
  /** sync stopped on quota, so multi-chain-merge was skipped */
  syncAborted: boolean | null;
  goldCreated: number | null;
  silverLinked: number | null;
  /** gold products by number of chains, {"2": n, "3": n} */
  multiChain: Record<string, number> | null;
  qualityReport: string | null;
  snapshotFile: string | null;
  logFile: string | null;
}
