/** The /admin/runs page: one table per kind of pipeline run
 *  (ingest_runs, silver_runs, gold_runs; migration 0049). */

export enum PipelineRunStatusEnum {
  /** a manual ingest the worker hasn't started yet */
  Queued = 'queued',
  Running = 'running',
  Ok = 'ok',
  Failed = 'failed',
  /** ingest only, worked out when read (the row says 'failed'): some chains
   *  came in, the others failed */
  Partial = 'partial',
  /** silver only: a daily LLM quota 429 stopped it, the rest waits */
  Quota = 'quota',
  /** the API restarted while the script ran (it was its child process) */
  Interrupted = 'interrupted',
  /** ingest only: "Stop ingest" asked; the worker stops it within a minute */
  Stopping = 'stopping',
  /** ingest only: stopped from the admin (Stop ingest) */
  Stopped = 'stopped',
}

/** Who started a silver or gold run. */
export enum PipelineRunSourceEnum {
  /** new_listings.py at the end of an ingest run (silver) */
  Ingest = 'ingest',
  /** run_gold_daily.sh from the API scheduler (gold) */
  Scheduler = 'scheduler',
  /** build_silver_products.py / build_gold_products.py run by hand */
  Manual = 'manual',
  /** one chain's gold sync right after its parse (chain_pipeline.py) */
  ChainSync = 'chain_sync',
}

export enum IngestJobEnum {
  PollDaily = 'poll_daily',
  RunDaily = 'run_daily',
  /** the 11:00 run of the chains that take most of the day (Tinex), in a queue of their own */
  RunDailySlow = 'run_daily_slow',
  RunRsDaily = 'run_rs_daily',
  /** the admin's "Ingest now" on the Chains page */
  Manual = 'manual',
}

/** poll_daily's verdict on a chain (run_daily doesn't probe). */
export enum IngestProbeEnum {
  Due = 'due',
  /** past 16:00 and still not out today: ingested as published */
  Deadline = 'deadline',
  NotOut = 'not_out',
  Already = 'already',
  ProbeFailed = 'probe_failed',
}

/** One stage (archive, parse) of one chain in an ingest run. */
export enum IngestStageStatusEnum {
  Pending = 'pending',
  Running = 'running',
  Ok = 'ok',
  Failed = 'failed',
  Skipped = 'skipped',
  Interrupted = 'interrupted',
}

/** What one ingest run did with one chain, stage by stage. */
export interface IIngestRunChain {
  chain: string;
  probe: IngestProbeEnum | null;
  /** the chain's own update stamp, when it prints one */
  asOf: string | null;
  archiveStatus: IngestStageStatusEnum;
  archiveStartedAt: string | null;
  archiveFinishedAt: string | null;
  archiveFiles: number | null;
  archiveNewFiles: number | null;
  parseStatus: IngestStageStatusEnum;
  parseStartedAt: string | null;
  parseFinishedAt: string | null;
  parseRows: number | null;
  parseStores: number | null;
  newPrices: number | null;
  /** listings first seen that day */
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
  /** a manual ingest's chains (Ingest now); null for the scheduled jobs */
  requestedChains: string[] | null;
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
  silverCreated: number;
  pricesLinked: number;
  stillWithout: number;
  /** chains a daily quota stop left for a later run */
  chainsLeft: string[];
  errors: string[];
  reportFile: string | null;
  source: PipelineRunSourceEnum;
}

/** A silver row a silver run built (by run id; by time window for older runs). */
export interface ISilverRunItem {
  silverProductId: string;
  chain: string;
  rawString: string;
  canonicalName: string;
  canonicalNameEn: string | null;
  brand: string | null;
  brandStatus: string;
  variant: string | null;
  packaging: string | null;
  sizeValue: number | null;
  sizeUnit: string | null;
  saleType: string | null;
  /** "Department › Subcategory" */
  category: string | null;
  barcode: string | null;
  createdAt: string;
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
  silverMoved: number | null;
  /** gold products by number of chains, {"2": n, "3": n} */
  multiChain: Record<string, number> | null;
  qualityReport: string | null;
  snapshotFile: string | null;
  logFile: string | null;
  source: PipelineRunSourceEnum;
  /** a failed or interrupted run's last log lines (gold logs are one file per day) */
  logTail: string | null;
}

export enum GoldRunItemKindEnum {
  /** linked to a gold product this run created */
  NewGold = 'new_gold',
  /** linked to a gold product that already existed */
  Joined = 'joined',
  /** a merge or split moved it from another gold product */
  Moved = 'moved',
}

/** A silver product a gold run put into gold or moved (by run id; by time window for older runs). */
export interface IGoldRunItem {
  silverProductId: string;
  chain: string;
  rawString: string;
  silverName: string;
  goldProductId: string;
  goldName: string;
  /** chains in that gold product now */
  goldChains: number;
  kind: GoldRunItemKindEnum;
  /** moved only; the name is null when the merge deleted that gold product */
  previousGoldProductId: string | null;
  previousGoldName: string | null;
  at: string;
}

/** Where one chain stands on a day, for the Runs page's day board. */
export enum RunsDayStateEnum {
  /** ingested, and its new listings are in silver and gold */
  Done = 'done',
  /** ingested, but some new listings have no silver, or in-scope silver no gold */
  RowsWaiting = 'rows_waiting',
  /** its import is running */
  Running = 'running',
  /** an Ingest now for it waits for the worker (behind a running import) */
  Queued = 'queued',
  /** polled, and the chain hasn't published today's list yet */
  NotOut = 'not_out',
  Failed = 'failed',
  /** no ingest touched it that day */
  Missing = 'missing',
}

/** a store's download in one ingest run (archiver.py's per-store page counts) */
export enum IngestStoreStateEnum {
  Done = 'done',
  Downloading = 'downloading',
  Pending = 'pending',
  /** finished with pages that failed */
  Failed = 'failed',
}

/** a chain's stores in one ingest run, counted by state */
export interface IIngestStoreProgress {
  total: number;
  done: number;
  downloading: number;
  pending: number;
  failed: number;
  pagesDone: number;
  pagesTotal: number;
}

/** one store of GET /admin/runs/ingest/:id/chains/:chain/stores */
export interface IIngestChainStore {
  externalId: string;
  /** null when the label matches no store we know (Kipper's files carry post ids) */
  name: string | null;
  town: string | null;
  state: IngestStoreStateEnum;
  pagesDone: number;
  pagesTotal: number;
  pagesFailed: number;
  /** the store's price list for the run's day is in the database */
  parsed: boolean;
}

/** One chain's day: its ingest (the run that did the work, else the latest
 *  poll), then what silver and gold made of its listings that day. */
/** why a chain's prices are old */
export enum ChainListIssueEnum {
  /** it keeps publishing a list with an old date printed on it (KAM) */
  SameList = 'same_list',
  /** no import read a list since (Amaro) */
  NoList = 'no_list',
}

/** a chain with no new price list for 3 days or more */
export interface IChainListWarning {
  issue: ChainListIssueEnum;
  /** the day its prices are really from, YYYY-MM-DD */
  listDate: string;
  days: number;
}

export interface IRunsDayChain {
  chain: string;
  chainName: string;
  state: RunsDayStateEnum;
  probe: IngestProbeEnum | null;
  archiveStatus: IngestStageStatusEnum | null;
  parseStatus: IngestStageStatusEnum | null;
  /** when the chain last moved: parse end, else archive start, else the run start */
  at: string | null;
  parseRows: number | null;
  /** listings first seen that day (the parse's count) */
  newListings: number | null;
  error: string | null;
  /** silver rows that day's silver runs built for the chain */
  silverCreated: number;
  /** listings first seen that day with no silver row yet */
  waitingForSilver: number;
  /** its silver rows that day's gold runs linked (or moved) into gold */
  goldLinked: number;
  /** in-scope silver built that day not in gold yet */
  waitingForGold: number;
  /** the run working on it or waiting to, now (queued, running or stopping): what Stop ingest stops */
  activeRun: IRunsDayActiveRun | null;
  /** the ingest run the row describes (for its store list) */
  runId: string | null;
  /** its stores by download state; null before discovery or for runs from before migration 0085 */
  storeProgress: IIngestStoreProgress | null;
  /** set when it had no new price list for 3 days or more, as of that day */
  listWarning: IChainListWarning | null;
}

export interface IRunsDayActiveRun {
  id: string;
  job: IngestJobEnum;
  status: PipelineRunStatusEnum;
  startedAt: string;
}

export interface IRunsDay {
  /** YYYY-MM-DD, Skopje time */
  day: string;
  /** run_daily.py ended that day (ok or failed): day_complete.py's first half */
  runDailyFinished: boolean;
  chains: IRunsDayChain[];
  /** that day's scheduled run_gold_daily.sh (the passes across chains), if it started */
  evening: IGoldRun | null;
}

/** the run tables the Runs page lists together */
export enum PipelineRunKindEnum {
  Ingest = 'ingest',
  Silver = 'silver',
  Gold = 'gold',
}

/** one row of GET /admin/runs: a run of any kind, newest first */
export type TPipelineRunEntry =
  | { kind: PipelineRunKindEnum.Ingest; run: IIngestRun }
  | { kind: PipelineRunKindEnum.Silver; run: ISilverRun }
  | { kind: PipelineRunKindEnum.Gold; run: IGoldRun };
