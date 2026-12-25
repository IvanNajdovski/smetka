import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { open } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';

import { and, asc, desc, eq, gt, inArray, ne, or, sql } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';

import type {
  GoldRunItemKindEnum,
  IGoldRun,
  IGoldRunItem,
  IGoldRunStep,
  IIngestChainStore,
  IIngestRun,
  IIngestRunChain,
  IPage,
  IRunsDay,
  IRunsDayChain,
  ISilverRun,
  ISilverRunItem,
  IngestJobEnum,
  IngestProbeEnum,
  IngestStageStatusEnum,
  PipelineRunSourceEnum,
  PipelineRunStatusEnum,
  TPipelineRunEntry,
} from '@smetka/shared-types';
import { IngestStoreStateEnum, OUT_OF_SCOPE_MAIN_CATEGORY_NAMES, PipelineRunKindEnum, RunsDayStateEnum } from '@smetka/shared-types';
import type { TAllRunsQuery, TPipelineRunsQuery } from '@smetka/validation';
import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { goldRuns, ingestRunChains, ingestRuns, silverRuns } from '../database/schema.js';
import { pageTotal } from '../../common/utils/page.utils.js';
import { listWarning, loadChainLists } from '../../common/chain-lists/chain-list-dates.js';
import { dayState, ingestRunStatus, storeState, summarizeProgress } from './pipeline-runs-admin.helpers.js';

const iso = (d: Date | null): string | null => d?.toISOString() ?? null;

/** run statuses that count as "failed" for the Failed only filter */
const NOT_OK = ['failed', 'interrupted', 'quota'];
/** a failed gold run's log tail: this many lines, from at most this many bytes */
const LOG_TAIL_LINES = 15;
const LOG_TAIL_BYTES = 8192;

/** Reads the pipeline run tables for /admin/runs. Written by
 *  IngestSchedulerService and services/ingest's run_log.py; read-only here.
 *  A run's silver rows and gold links are the ones carrying its id
 *  (migration 0051). Runs from before that have no tagged rows; for them
 *  the rows created (links: or moved) in the run's time window are shown. */
@Injectable()
export class PipelineRunsAdminService {
  constructor(
    @Inject('DRIZZLE_DB') private readonly db: TDrizzleDB,
    private readonly config: ConfigService,
  ) {}

  /** `activeOnly` drops the half-hourly polls that found nothing to ingest
   *  and didn't fail (most of them); a running one is kept. */
  private ingestWhere({ job, activeOnly, chain, failedOnly }: TPipelineRunsQuery): SQL | undefined {
    // with a chain: runs that archived or parsed it (a poll that only probed it doesn't count)
    const chainRow = chain
      ? sql`exists (select 1 from ingest_run_chains c where c.ingest_run_id = ${ingestRuns.id} and c.chain = ${chain}
                    and c.archive_status <> 'skipped'${failedOnly ? sql` and (c.archive_status in ('failed', 'interrupted') or c.parse_status in ('failed', 'interrupted'))` : sql``})`
      : undefined;
    const failed =
      failedOnly && !chain
        ? or(
            inArray(ingestRuns.status, NOT_OK),
            sql`exists (select 1 from ingest_run_chains c where c.ingest_run_id = ${ingestRuns.id}
                        and (c.archive_status in ('failed', 'interrupted') or c.parse_status in ('failed', 'interrupted')))`,
          )
        : undefined;
    const filters = [
      job ? eq(ingestRuns.job, job) : undefined,
      chainRow,
      failed,
      activeOnly
        ? or(
            gt(ingestRuns.ingestedCount, 0),
            ne(ingestRuns.status, 'ok'),
            sql`exists (select 1 from ingest_run_chains c where c.ingest_run_id = ${ingestRuns.id}
                        and (c.archive_status not in ('skipped', 'pending') or c.parse_status = 'failed'))`,
          )
        : undefined,
    ].filter((f) => f !== undefined);
    return filters.length ? and(...filters) : undefined;
  }


  async ingestRuns(q: TPipelineRunsQuery): Promise<IPage<IIngestRun>> {
    const where = this.ingestWhere(q);
    const [runs, [counted]] = await Promise.all([
      this.db.select().from(ingestRuns).where(where).orderBy(desc(ingestRuns.startedAt)).limit(q.limit).offset(q.offset),
      this.db.select({ n: sql<number>`count(*)::int` }).from(ingestRuns).where(where),
    ]);
    return { items: await this.ingestItems(runs), total: counted?.n ?? 0 };
  }

  private async ingestItems(runs: (typeof ingestRuns.$inferSelect)[]): Promise<IIngestRun[]> {
    const chains = runs.length
      ? await this.db
          .select()
          .from(ingestRunChains)
          .where(inArray(ingestRunChains.ingestRunId, runs.map((r) => r.id)))
          .orderBy(asc(ingestRunChains.chain))
      : [];
    return runs.map((r) => ({
      id: r.id,
      job: r.job as IngestJobEnum,
      startedAt: r.startedAt.toISOString(),
      finishedAt: iso(r.finishedAt),
      status: ingestRunStatus(r.status as PipelineRunStatusEnum, chains.filter((c) => c.ingestRunId === r.id)),
      exitCode: r.exitCode,
      ingestedCount: r.ingestedCount,
      logFile: r.logFile,
      requestedChains: r.requestedChains ?? null,
      chains: chains.filter((c) => c.ingestRunId === r.id).map(
        (c): IIngestRunChain => ({
          chain: c.chain,
          probe: c.probe as IngestProbeEnum | null,
          asOf: c.asOf,
          archiveStatus: c.archiveStatus as IngestStageStatusEnum,
          archiveStartedAt: iso(c.archiveStartedAt),
          archiveFinishedAt: iso(c.archiveFinishedAt),
          archiveFiles: c.archiveFiles,
          archiveNewFiles: c.archiveNewFiles,
          parseStatus: c.parseStatus as IngestStageStatusEnum,
          parseStartedAt: iso(c.parseStartedAt),
          parseFinishedAt: iso(c.parseFinishedAt),
          parseRows: c.parseRows,
          parseStores: c.parseStores,
          newPrices: c.newPrices,
          newListings: c.newListings,
          error: c.error,
        }),
      ),
    }));
  }

  private silverWhere({ chain, failedOnly }: TPipelineRunsQuery): SQL | undefined {
    const filters = [
      // a chain: it built rows for it, or a quota stop left it waiting
      chain
        ? sql`(exists (select 1 from silver_products sp join chains ch on ch.id = sp.chain_id
                       where sp.silver_run_id = ${silverRuns.id} and ch.slug = ${chain})
               or ${chain} = any(${silverRuns.chainsLeft}))`
        : undefined,
      failedOnly ? inArray(silverRuns.status, NOT_OK) : undefined,
    ].filter((f): f is SQL => f !== undefined);
    return filters.length ? and(...filters) : undefined;
  }

  async silverRuns(q: TPipelineRunsQuery): Promise<IPage<ISilverRun>> {
    const where = this.silverWhere(q);
    const [rows, [counted]] = await Promise.all([
      this.db.select().from(silverRuns).where(where).orderBy(desc(silverRuns.startedAt)).limit(q.limit).offset(q.offset),
      this.db.select({ n: sql<number>`count(*)::int` }).from(silverRuns).where(where),
    ]);
    return { items: rows.map((r) => this.silverRun(r)), total: counted?.n ?? 0 };
  }

  private silverRun(r: typeof silverRuns.$inferSelect): ISilverRun {
    return {
      id: r.id,
      ingestRunId: r.ingestRunId,
      day: r.day,
      untilDay: r.untilDay,
      startedAt: r.startedAt.toISOString(),
      finishedAt: iso(r.finishedAt),
      status: r.status as PipelineRunStatusEnum,
      listingsFound: r.listingsFound,
      silverCreated: r.silverCreated,
      pricesLinked: r.pricesLinked,
      stillWithout: r.stillWithout,
      chainsLeft: r.chainsLeft,
      errors: r.errors,
      reportFile: r.reportFile,
      source: r.source as PipelineRunSourceEnum,
    };
  }

  /** silver rows created while the run ran (until now if it still runs) */
  async silverRunItems(runId: string, limit: number, offset: number): Promise<IPage<ISilverRunItem>> {
    const [run] = await this.db.select().from(silverRuns).where(eq(silverRuns.id, runId));
    if (!run) throw new NotFoundException('Silver run not found');
    const [tagged] = await this.db.execute<{ n: boolean }>(
      sql`select exists (select 1 from silver_products where silver_run_id = ${runId}) as n`,
    );
    const inRun = tagged?.n
      ? sql`sp.silver_run_id = ${runId}`
      : sql`sp.created_at >= ${run.startedAt.toISOString()}::timestamptz and sp.created_at <= coalesce(${iso(run.finishedAt)}::timestamptz, now())`;
    const rows = await this.db.execute<{
      id: string;
      slug: string;
      raw_string: string;
      canonical_name: string;
      canonical_name_en: string | null;
      brand: string | null;
      brand_status: string;
      variant: string | null;
      packaging: string | null;
      size_value: string | null;
      size_unit: string | null;
      sale_type: string | null;
      category: string | null;
      barcode: string | null;
      created_at: Date | string;
      total_count: number;
    }>(sql`
      select count(*) over ()::int as total_count, sp.id, c.slug, sp.raw_string, sp.canonical_name, sp.canonical_name_en,
             b.canonical_name as brand, sp.brand_status::text as brand_status, sp.variant, sp.packaging,
             sp.size_value::text as size_value, sp.size_unit::text as size_unit, sp.sale_type::text as sale_type,
             case when cat.id is null then null
                  when parent.id is null then cat.name else parent.name || ' › ' || cat.name end as category,
             sp.barcode, sp.created_at
      from silver_products sp
      join chains c on c.id = sp.chain_id
      left join brands b on b.id = sp.brand_id
      left join categories cat on cat.id = sp.category_id
      left join categories parent on parent.id = cat.parent_id
      where ${inRun}
      order by c.slug, sp.canonical_name
      limit ${limit} offset ${offset}`);
    const items = rows.map((r) => ({
      silverProductId: r.id,
      chain: r.slug,
      rawString: r.raw_string,
      canonicalName: r.canonical_name,
      canonicalNameEn: r.canonical_name_en,
      brand: r.brand,
      brandStatus: r.brand_status,
      variant: r.variant,
      packaging: r.packaging,
      sizeValue: r.size_value === null ? null : Number(r.size_value),
      sizeUnit: r.size_unit,
      saleType: r.sale_type,
      category: r.category,
      barcode: r.barcode,
      createdAt: new Date(r.created_at).toISOString(),
    }));
    return { items, total: await pageTotal(rows, offset, () => this.silverRunItems(runId, 1, 0)) };
  }

  private goldWhere({ chain, failedOnly }: TPipelineRunsQuery): SQL | undefined {
    const filters = [
      // a chain: the run linked or moved one of its listings
      chain
        ? sql`exists (select 1 from silver_products_gold_product l join silver_products sp on sp.id = l.silver_product_id
                      join chains ch on ch.id = sp.chain_id
                      where (l.gold_run_id = ${goldRuns.id} or l.moved_by_gold_run_id = ${goldRuns.id}) and ch.slug = ${chain})`
        : undefined,
      failedOnly ? or(inArray(goldRuns.status, NOT_OK), sql`coalesce(${goldRuns.exitCode}, 0) <> 0`) : undefined,
    ].filter((f): f is SQL => f !== undefined);
    return filters.length ? and(...filters) : undefined;
  }

  /** the run tables in `kinds` as one list, newest first, paged in SQL over
   *  their union; each table keeps its own filters (job and activeOnly narrow
   *  the ingest runs only) */
  async allRuns(q: TAllRunsQuery): Promise<IPage<TPipelineRunEntry>> {
    const tables = { ingest: ingestRuns, silver: silverRuns, gold: goldRuns } as const;
    const wheres = { ingest: this.ingestWhere(q), silver: this.silverWhere(q), gold: this.goldWhere(q) };
    const union = sql.join(
      q.kinds.map(
        (k) =>
          sql`select ${k}::text as kind, ${tables[k].id} as id, ${tables[k].startedAt} as started_at from ${tables[k]}${
            wheres[k] ? sql` where ${wheres[k]}` : sql``
          }`,
      ),
      sql` union all `,
    );
    const rows = await this.db.execute<{ kind: TAllRunsQuery['kinds'][number]; id: string; total_count: number }>(sql`
      select kind, id, count(*) over ()::int as total_count from (${union}) u
      order by started_at desc, id limit ${q.limit} offset ${q.offset}`);
    const ids = (k: string) => rows.filter((r) => r.kind === k).map((r) => r.id);
    const fetch = <T>(k: keyof typeof tables, load: (list: string[]) => Promise<T[]>) => (ids(k).length ? load(ids(k)) : Promise.resolve([]));
    const [ing, sil, gol] = await Promise.all([
      fetch('ingest', (l) => this.db.select().from(ingestRuns).where(inArray(ingestRuns.id, l))),
      fetch('silver', (l) => this.db.select().from(silverRuns).where(inArray(silverRuns.id, l))),
      fetch('gold', (l) => this.db.select().from(goldRuns).where(inArray(goldRuns.id, l))),
    ]);
    const byId = new Map<string, TPipelineRunEntry>();
    for (const run of await this.ingestItems(ing)) byId.set(run.id, { kind: PipelineRunKindEnum.Ingest, run });
    for (const r of sil) byId.set(r.id, { kind: PipelineRunKindEnum.Silver, run: this.silverRun(r) });
    for (const run of await Promise.all(gol.map((r) => this.goldRun(r)))) byId.set(run.id, { kind: PipelineRunKindEnum.Gold, run });
    const items = rows.map((r) => byId.get(r.id)).filter((e): e is TPipelineRunEntry => e !== undefined);
    return { items, total: await pageTotal(rows, q.offset, () => this.allRuns({ ...q, limit: 1, offset: 0 })) };
  }

  async goldRuns(q: TPipelineRunsQuery): Promise<IPage<IGoldRun>> {
    const where = this.goldWhere(q);
    const [rows, [counted]] = await Promise.all([
      this.db.select().from(goldRuns).where(where).orderBy(desc(goldRuns.startedAt)).limit(q.limit).offset(q.offset),
      this.db.select({ n: sql<number>`count(*)::int` }).from(goldRuns).where(where),
    ]);
    const items = await Promise.all(rows.map((r) => this.goldRun(r)));
    return { items, total: counted?.n ?? 0 };
  }

  private async goldRun(r: typeof goldRuns.$inferSelect): Promise<IGoldRun> {
    const failed = NOT_OK.includes(r.status) || (r.exitCode ?? 0) !== 0;
    return {
      id: r.id,
      startedAt: r.startedAt.toISOString(),
      finishedAt: iso(r.finishedAt),
      status: r.status as PipelineRunStatusEnum,
      exitCode: r.exitCode,
      steps: r.steps as IGoldRunStep[],
      syncAborted: r.syncAborted,
      goldCreated: r.goldCreated,
      silverLinked: r.silverLinked,
      silverMoved: r.silverMoved,
      multiChain: r.multiChain as Record<string, number> | null,
      qualityReport: r.qualityReport,
      snapshotFile: r.snapshotFile,
      logFile: r.logFile,
      source: r.source as PipelineRunSourceEnum,
      logTail: failed && r.logFile ? await this.logTail(r.logFile) : null,
    };
  }

  /** the last lines of a log under data/logs, or null when it's missing or
   *  the path points elsewhere */
  private async logTail(logFile: string): Promise<string | null> {
    const logsDir = resolve(this.config.get<string>('INGEST_LOGS_DIR') ?? join(process.cwd(), '..', '..', 'data', 'logs'));
    // run rows store the path from the repo root (data/logs/…)
    const path = resolve(logsDir, logFile.replace(/^data\/logs\//, ''));
    const rel = relative(logsDir, path);
    if (rel.startsWith('..') || rel.includes(`..${sep}`)) return null;
    try {
      const fh = await open(path, 'r');
      try {
        const { size } = await fh.stat();
        const length = Math.min(size, LOG_TAIL_BYTES);
        const buf = Buffer.alloc(length);
        await fh.read(buf, 0, length, size - length);
        return buf.toString('utf8').trimEnd().split('\n').slice(-LOG_TAIL_LINES).join('\n') || null;
      } finally {
        await fh.close();
      }
    } catch {
      return null;
    }
  }

  /** where each enabled chain stands on `day` (Skopje date, default today):
   *  the ingest that did its work (else its latest poll), and what that
   *  day's silver and gold runs made of its listings. Silver and gold runs
   *  aren't per chain, but the rows they write carry the run id. */
  async day(day?: string): Promise<IRunsDay> {
    const theDay = day ? sql`${day}::date` : sql`(now() at time zone 'Europe/Skopje')::date`;
    const onDay = (col: SQL) => sql`(${col} at time zone 'Europe/Skopje')::date = (select d from d)`;
    const rows = await this.db.execute<{
      day: string;
      slug: string;
      name: string;
      probe: string | null;
      archive_status: string | null;
      parse_status: string | null;
      at: string | null;
      parse_rows: number | null;
      new_listings: number | null;
      error: string | null;
      run_id: string | null;
      archive_progress: Record<string, [number, number, number]> | null;
      run_running: boolean | null;
      active_id: string | null;
      active_job: string | null;
      active_status: string | null;
      active_started: string | null;
      silver: number;
      no_silver: number;
      gold: number;
      no_gold: number;
    }>(sql`
      with d as (select ${theDay} d),
      ing as (
        select distinct on (c.chain) c.chain, c.probe, c.archive_status, c.parse_status, c.parse_rows, c.new_listings,
               c.error, c.ingest_run_id as run_id, c.archive_progress,
               coalesce(c.parse_finished_at, c.archive_started_at, r.started_at) as at, r.status = 'running' as run_running
        from ingest_run_chains c join ingest_runs r on r.id = c.ingest_run_id
        where ${onDay(sql`r.started_at`)} and r.job <> 'run_rs_daily'
        -- the run that archived it wins over the polls that only probed it; of
        -- two runs started together (two schedulers), the one still working or
        -- the one that finished both stages
        order by c.chain, (c.archive_status <> 'skipped') desc, r.started_at desc, (r.status = 'running') desc,
                 (c.archive_status = 'ok' and c.parse_status = 'ok') desc),
      -- today only: the run working on the chain now, or waiting to (a queued
      -- Ingest now has no chain rows until it starts); the oldest first
      act as (
        select ch.slug, r.id, r.job, r.status, r.started_at
        from ingest_runs r join chains ch on ch.slug = any(r.requested_chains)
        where r.status in ('queued', 'running', 'stopping') and ${theDay} = (now() at time zone 'Europe/Skopje')::date
        union all
        select c.chain, r.id, r.job, r.status, r.started_at
        from ingest_run_chains c join ingest_runs r on r.id = c.ingest_run_id
        where r.status in ('running', 'stopping') and r.requested_chains is null
          and (c.archive_status in ('pending', 'running') or c.parse_status in ('pending', 'running'))
          and ${theDay} = (now() at time zone 'Europe/Skopje')::date),
      active as (select distinct on (slug) * from act order by slug, (status <> 'queued') desc, started_at),
      sr as (select id from silver_runs where ${onDay(sql`started_at`)}),
      gr as (select id from gold_runs where ${onDay(sql`started_at`)}),
      sil as (
        select sp.chain_id, count(*)::int n,
               count(*) filter (where coalesce(pc.name, cat.name, '') not in ${[...OUT_OF_SCOPE_MAIN_CATEGORY_NAMES]}
                 and not exists (select 1 from silver_products_gold_product l where l.silver_product_id = sp.id))::int no_gold
        from silver_products sp
        left join categories cat on cat.id = sp.category_id
        left join categories pc on pc.id = cat.parent_id
        where sp.silver_run_id in (select id from sr) group by 1),
      gl as (
        select sp.chain_id, count(*)::int n from silver_products_gold_product l join silver_products sp on sp.id = l.silver_product_id
        where l.gold_run_id in (select id from gr) or l.moved_by_gold_run_id in (select id from gr) group by 1),
      wait as (
        select r.chain_id, count(*)::int n from raw_products r
        where r.first_seen = (select d from d) and r.last_seen >= (select d from d) and r.silver_product_id is null
          and not exists (select 1 from silver_products sp where sp.chain_id = r.chain_id and sp.raw_string = r.raw_string)
        group by 1)
      select (select d from d)::text as day, ch.slug, ch.name, i.probe, i.archive_status, i.parse_status, i.at, i.parse_rows,
             i.new_listings, i.error, i.run_id, i.archive_progress, i.run_running, a.id active_id, a.job active_job, a.status active_status,
             a.started_at active_started, coalesce(s.n, 0) silver, coalesce(w.n, 0) no_silver,
             coalesce(g.n, 0) gold, coalesce(s.no_gold, 0) no_gold
      from chains ch
      left join ing i on i.chain = ch.slug
      left join active a on a.slug = ch.slug
      left join sil s on s.chain_id = ch.id
      left join gl g on g.chain_id = ch.id
      left join wait w on w.chain_id = ch.id
      where ch.enabled
      order by ch.name`);
    const theDayText = rows[0]?.day ?? day ?? '';
    const [[evening], [finished], lists] = await Promise.all([
      this.db
        .select()
        .from(goldRuns)
        .where(and(eq(goldRuns.source, 'scheduler'), sql`(${goldRuns.startedAt} at time zone 'Europe/Skopje')::date = ${theDayText}::date`))
        .orderBy(desc(goldRuns.startedAt))
        .limit(1),
      this.db.execute<{ n: boolean }>(sql`
        select exists (select 1 from ingest_runs where job = 'run_daily' and status <> 'running' and finished_at is not null
                         and (started_at at time zone 'Europe/Skopje')::date = ${theDayText}::date) n`),
      loadChainLists(this.db, theDay),
    ]);
    const warnings = new Map(lists.rows.map((l) => [l.slug, listWarning(l, lists.today)]));
    const chains = rows.map((r): IRunsDayChain => {
      const base = {
        probe: r.probe as IngestProbeEnum | null,
        archiveStatus: r.archive_status as IngestStageStatusEnum | null,
        parseStatus: r.parse_status as IngestStageStatusEnum | null,
        runRunning: r.run_running ?? false,
        waitingForSilver: r.no_silver,
        waitingForGold: r.no_gold,
      };
      return {
        chain: r.slug,
        chainName: r.name,
        listWarning: warnings.get(r.slug) ?? null,
        state: r.active_status === 'queued' ? RunsDayStateEnum.Queued : r.active_id ? RunsDayStateEnum.Running : dayState(base),
        probe: base.probe,
        archiveStatus: base.archiveStatus,
        parseStatus: base.parseStatus,
        at: r.at ? new Date(r.at).toISOString() : null,
        parseRows: r.parse_rows,
        newListings: r.new_listings,
        error: r.error,
        silverCreated: r.silver,
        waitingForSilver: r.no_silver,
        goldLinked: r.gold,
        waitingForGold: r.no_gold,
        activeRun: r.active_id
          ? {
              id: r.active_id,
              job: r.active_job as IngestJobEnum,
              status: r.active_status as PipelineRunStatusEnum,
              startedAt: new Date(r.active_started!).toISOString(),
            }
          : null,
        runId: r.run_id,
        storeProgress: summarizeProgress(r.archive_progress),
      };
    });
    return {
      day: theDayText,
      runDailyFinished: finished?.n ?? false,
      chains,
      evening: evening ? await this.goldRun(evening) : null,
    };
  }

  /** one chain's stores in one ingest run: download state (archiver.py's page
   *  counts) and whether the store's list for the run's day is parsed */
  async ingestChainStores(runId: string, chain: string): Promise<IIngestChainStore[]> {
    const [row] = await this.db.execute<{
      progress: Record<string, [number, number, number]> | null;
      day: string;
      chain_id: string;
    }>(sql`
      select c.archive_progress progress, (r.started_at at time zone 'Europe/Skopje')::date::text as day, ch.id chain_id
      from ingest_run_chains c join ingest_runs r on r.id = c.ingest_run_id join chains ch on ch.slug = c.chain
      where c.ingest_run_id = ${runId} and c.chain = ${chain}`);
    if (!row) throw new NotFoundException('No such chain in that run');
    const stores = await this.db.execute<{ external_id: string; name: string; town: string | null; parsed: boolean }>(sql`
      select s.external_id, s.name, s.town,
             exists (select 1 from store_days sd where sd.store_no = s.store_no and sd.day = ${row.day}::date) parsed
      from stores s
      where s.chain_id = ${row.chain_id} and not coalesce(s.locator_only, false)`);
    const byId = new Map(stores.map((s) => [s.external_id, s]));
    // before discovery (or a run from before migration 0085): every store, by its parsed list
    const entries: [string, [number, number, number]][] = row.progress
      ? Object.entries(row.progress)
      : stores.map((s) => [s.external_id, s.parsed ? [1, 1, 0] : [0, 1, 0]]);
    const order = [IngestStoreStateEnum.Failed, IngestStoreStateEnum.Downloading, IngestStoreStateEnum.Pending, IngestStoreStateEnum.Done];
    return entries
      .map(([externalId, counts]): IIngestChainStore => {
        const s = byId.get(externalId);
        return {
          externalId,
          name: s?.name ?? null,
          town: s?.town ?? null,
          state: storeState(counts),
          pagesDone: counts[0],
          pagesTotal: counts[1],
          pagesFailed: counts[2],
          parsed: s?.parsed ?? false,
        };
      })
      .sort(
        (a, b) =>
          order.indexOf(a.state) - order.indexOf(b.state) ||
          (a.name ?? a.externalId).localeCompare(b.name ?? b.externalId, 'mk', { numeric: true }),
      );
  }

  /** silver -> gold links created or moved while the run ran */
  async goldRunItems(runId: string, limit: number, offset: number, kind?: string): Promise<IPage<IGoldRunItem>> {
    const [run] = await this.db.select().from(goldRuns).where(eq(goldRuns.id, runId));
    if (!run) throw new NotFoundException('Gold run not found');
    // postgres.js can't bind a Date inside raw sql``: pass ISO text and cast
    const started = sql`${run.startedAt.toISOString()}::timestamptz`;
    const until = sql`coalesce(${iso(run.finishedAt)}::timestamptz, now())`;
    const [tagged] = await this.db.execute<{ n: boolean }>(sql`
      select exists (select 1 from silver_products_gold_product
                     where gold_run_id = ${runId} or moved_by_gold_run_id = ${runId}) as n`);
    // made = linked by this run; moved = re-pointed by it (and not made by it)
    const made = tagged?.n
      ? sql`l.gold_run_id = ${runId}`
      : sql`(l.created_at >= ${started} and l.created_at <= ${until})`;
    const moved = tagged?.n
      ? sql`l.moved_by_gold_run_id = ${runId}`
      : sql`(l.moved_at >= ${started} and l.moved_at <= ${until})`;
    const newGold = tagged?.n ? sql`g.gold_run_id = ${runId}` : sql`g.created_at >= ${started}`;
    const rows = await this.db.execute<{
      silver_product_id: string;
      slug: string;
      raw_string: string;
      silver_name: string;
      gold_product_id: string;
      gold_name: string;
      gold_chains: number;
      kind: string;
      previous_gold_product_id: string | null;
      previous_gold_name: string | null;
      at: Date | string;
      total_count: number;
    }>(sql`
      select x.*, count(*) over ()::int as total_count from (
        select l.silver_product_id, c.slug, sp.raw_string, sp.canonical_name as silver_name,
               g.id as gold_product_id, g.canonical_name as gold_name,
               (select count(distinct s2.chain_id)::int from silver_products_gold_product l2
                join silver_products s2 on s2.id = l2.silver_product_id where l2.gold_product_id = g.id) as gold_chains,
               case when ${made} then case when ${newGold} then 'new_gold' else 'joined' end
                    else 'moved' end as kind,
               case when not (${made}) then l.previous_gold_product_id end as previous_gold_product_id,
               case when not (${made}) then pg.canonical_name end as previous_gold_name,
               case when ${made} then l.created_at else l.moved_at end as at
        from silver_products_gold_product l
        join silver_products sp on sp.id = l.silver_product_id
        join chains c on c.id = sp.chain_id
        join gold_products g on g.id = l.gold_product_id
        left join gold_products pg on pg.id = l.previous_gold_product_id
        where ${made} or ${moved}
      ) x
      where ${kind ?? null}::text is null or x.kind = ${kind ?? null}
      order by x.gold_name, x.slug
      limit ${limit} offset ${offset}`);
    const items = rows.map((r) => ({
      silverProductId: r.silver_product_id,
      chain: r.slug,
      rawString: r.raw_string,
      silverName: r.silver_name,
      goldProductId: r.gold_product_id,
      goldName: r.gold_name,
      goldChains: Number(r.gold_chains),
      kind: r.kind as GoldRunItemKindEnum,
      previousGoldProductId: r.previous_gold_product_id,
      previousGoldName: r.previous_gold_name,
      at: new Date(r.at).toISOString(),
    }));
    return { items, total: await pageTotal(rows, offset, () => this.goldRunItems(runId, 1, 0, kind)) };
  }
}
