import { Inject, Injectable, NotFoundException } from '@nestjs/common';

import { and, asc, desc, eq, gt, inArray, ne, or, sql } from 'drizzle-orm';

import type {
  GoldRunItemKindEnum,
  IGoldRun,
  IGoldRunItem,
  IGoldRunStep,
  IIngestRun,
  IIngestRunChain,
  IPage,
  ISilverRun,
  ISilverRunItem,
  IngestJobEnum,
  IngestProbeEnum,
  IngestStageStatusEnum,
  PipelineRunSourceEnum,
  PipelineRunStatusEnum,
} from '@smetka/shared-types';
import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { goldRuns, ingestRunChains, ingestRuns, silverRuns } from '../database/schema.js';
import { pageTotal } from '../../common/utils/page.utils.js';

const iso = (d: Date | null): string | null => d?.toISOString() ?? null;

/** Reads the pipeline run tables for /admin/runs. Written by
 *  IngestSchedulerService and services/ingest's run_log.py; read-only here.
 *  A run's silver rows and gold links are the ones carrying its id
 *  (migration 0051). Runs from before that have no tagged rows; for them
 *  the rows created (links: or moved) in the run's time window are shown. */
@Injectable()
export class PipelineRunsAdminService {
  constructor(@Inject('DRIZZLE_DB') private readonly db: TDrizzleDB) {}

  /** `activeOnly` drops the half-hourly polls that found nothing to ingest
   *  and didn't fail (most of them); a running one is kept. */
  async ingestRuns(limit: number, offset: number, job?: string, activeOnly = false): Promise<IPage<IIngestRun>> {
    const filters = [
      job ? eq(ingestRuns.job, job) : undefined,
      activeOnly
        ? or(
            gt(ingestRuns.ingestedCount, 0),
            ne(ingestRuns.status, 'ok'),
            sql`exists (select 1 from ingest_run_chains c where c.ingest_run_id = ${ingestRuns.id}
                        and (c.archive_status not in ('skipped', 'pending') or c.parse_status = 'failed'))`,
          )
        : undefined,
    ].filter((f) => f !== undefined);
    const where = filters.length ? and(...filters) : undefined;
    const [runs, [counted]] = await Promise.all([
      this.db.select().from(ingestRuns).where(where).orderBy(desc(ingestRuns.startedAt)).limit(limit).offset(offset),
      this.db.select({ n: sql<number>`count(*)::int` }).from(ingestRuns).where(where),
    ]);
    const chains = runs.length
      ? await this.db
          .select()
          .from(ingestRunChains)
          .where(inArray(ingestRunChains.ingestRunId, runs.map((r) => r.id)))
          .orderBy(asc(ingestRunChains.chain))
      : [];
    const items = runs.map((r) => ({
      id: r.id,
      job: r.job as IngestJobEnum,
      startedAt: r.startedAt.toISOString(),
      finishedAt: iso(r.finishedAt),
      status: r.status as PipelineRunStatusEnum,
      exitCode: r.exitCode,
      ingestedCount: r.ingestedCount,
      logFile: r.logFile,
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
    return { items, total: counted?.n ?? 0 };
  }

  async silverRuns(limit: number, offset: number): Promise<IPage<ISilverRun>> {
    const [rows, [counted]] = await Promise.all([
      this.db.select().from(silverRuns).orderBy(desc(silverRuns.startedAt)).limit(limit).offset(offset),
      this.db.select({ n: sql<number>`count(*)::int` }).from(silverRuns),
    ]);
    const items = rows.map((r) => ({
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
    }));
    return { items, total: counted?.n ?? 0 };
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

  async goldRuns(limit: number, offset: number): Promise<IPage<IGoldRun>> {
    const [rows, [counted]] = await Promise.all([
      this.db.select().from(goldRuns).orderBy(desc(goldRuns.startedAt)).limit(limit).offset(offset),
      this.db.select({ n: sql<number>`count(*)::int` }).from(goldRuns),
    ]);
    const items = rows.map((r) => ({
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
    }));
    return { items, total: counted?.n ?? 0 };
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
