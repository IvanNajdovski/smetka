import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import { and, asc, eq, inArray, ne, sql, type SQL } from 'drizzle-orm';

import { ChainAdminFilterEnum } from '@smetka/shared-types';
import type { IAdminPage, IChain, IChainIngestRequest, IChainIngestStop } from '@smetka/shared-types';
import type { TAdminListQuery, TUpdateChainInput } from '@smetka/validation';
import { filterCountColumns, nameSearch, parseFilterKeys, splitCounts, whereAll } from '../../common/search/admin-search.helpers.js';
import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { chains, ingestRunChains, ingestRuns } from '../database/schema.js';

/** Chains page quick filters, on the unaliased `chains` table */
const CHAIN_FILTER_SQL: Record<ChainAdminFilterEnum, string> = {
  [ChainAdminFilterEnum.Disabled]: 'not chains.enabled',
  [ChainAdminFilterEnum.NoLogo]: 'chains.logo_url is null',
  [ChainAdminFilterEnum.Unreleased]: `not exists (select 1 from silver_products s
    join silver_products_gold_product l on l.silver_product_id = s.id
    join gold_products g on g.id = l.gold_product_id and g.status = 'released'
    where s.chain_id = chains.id)`,
};

const chainSearch = (term?: string): SQL | undefined =>
  nameSearch(term, [
    (p) => sql`chains.name ilike ${p}`,
    (p) => sql`chains.slug ilike ${p}`,
    (p) => sql`exists (select 1 from chain_translations t where t.chain_id = chains.id and t.name ilike ${p})`,
  ]);

/** admin CRUD for the `chains` table — same shape as CatalogAdminService's
 *  brand endpoints (partial-update PATCH + separate logo/image upload
 *  slots). `list()` (every chain) feeds pickers; `page()` the Chains page. */
@Injectable()
export class ChainsAdminService {
  constructor(@Inject('DRIZZLE_DB') private readonly db: TDrizzleDB) {}

  /** "Ingest now": queues a manual ingest (archive + parse) of the chain for
   *  the worker, which picks it up within a minute (ingest-scheduler). One
   *  waiting or running request per chain. */
  async queueIngest(id: string): Promise<IChainIngestRequest> {
    const [chain] = await this.db.select({ slug: chains.slug }).from(chains).where(eq(chains.id, id));
    if (!chain) throw new NotFoundException(`chain ${id} not found`);
    const [pending] = await this.db
      .select({ id: ingestRuns.id, status: ingestRuns.status })
      .from(ingestRuns)
      .where(
        and(
          eq(ingestRuns.job, 'manual'),
          inArray(ingestRuns.status, ['queued', 'running']),
          sql`${chain.slug} = any(${ingestRuns.requestedChains})`,
        ),
      )
      .limit(1);
    if (pending) throw new ConflictException(`${chain.slug} is already ${pending.status === 'queued' ? 'waiting' : 'being ingested'}`);
    // a scheduled run (11:00, a poll) still downloading or parsing it
    if ((await this.runsWorkingOn(chain.slug)).length) throw new ConflictException(`${chain.slug} is being ingested right now`);
    const [row] = await this.db
      .insert(ingestRuns)
      .values({ job: 'manual', status: 'queued', requestedChains: [chain.slug], logFile: 'data/logs/manual_ingest.log' })
      .returning({ id: ingestRuns.id, startedAt: ingestRuns.startedAt });
    return { runId: row.id, chain: chain.slug, status: 'queued', queuedAt: row.startedAt.toISOString() };
  }

  /** "Stop ingest": a queued Ingest now for the chain is stopped at once; a
   *  running run that covers it is marked 'stopping', and the worker kills
   *  its script within a minute (a whole 11:00 run or poll, if that is what
   *  is working on it: their other chains are picked up by the next poll or
   *  an Ingest now) */
  async stopIngest(id: string): Promise<IChainIngestStop> {
    const [chain] = await this.db.select({ slug: chains.slug }).from(chains).where(eq(chains.id, id));
    if (!chain) throw new NotFoundException(`chain ${id} not found`);
    const stopped = await this.db
      .update(ingestRuns)
      .set({ status: 'stopped', finishedAt: new Date() })
      .where(and(eq(ingestRuns.status, 'queued'), sql`${chain.slug} = any(${ingestRuns.requestedChains})`))
      .returning({ id: ingestRuns.id });
    const manual = await this.db
      .select({ id: ingestRuns.id })
      .from(ingestRuns)
      .where(and(eq(ingestRuns.status, 'running'), sql`${chain.slug} = any(${ingestRuns.requestedChains})`));
    const ids = [...new Set([...manual.map((r) => r.id), ...(await this.runsWorkingOn(chain.slug))])];
    const stopping = ids.length
      ? await this.db
          .update(ingestRuns)
          .set({ status: 'stopping' })
          .where(and(inArray(ingestRuns.id, ids), eq(ingestRuns.status, 'running')))
          .returning({ id: ingestRuns.id })
      : [];
    return { chain: chain.slug, stopped: stopped.length, stopping: stopping.length };
  }

  // running runs with the chain's download or parse not finished
  private async runsWorkingOn(slug: string): Promise<string[]> {
    const rows = await this.db
      .selectDistinct({ id: ingestRuns.id })
      .from(ingestRunChains)
      .innerJoin(ingestRuns, eq(ingestRuns.id, ingestRunChains.ingestRunId))
      .where(
        and(
          eq(ingestRunChains.chain, slug),
          eq(ingestRuns.status, 'running'),
          sql`(${ingestRunChains.archiveStatus} in ('pending', 'running') or ${ingestRunChains.parseStatus} in ('pending', 'running'))`,
        ),
      );
    return rows.map((r) => r.id);
  }

  async list(): Promise<IChain[]> {
    const rows = await this.db.select().from(chains).orderBy(asc(chains.name));
    return rows.map(this.toIChain);
  }

  /** the Chains page: search by any name (either script, translations),
   *  quick filters with counts, pages */
  async page(q: TAdminListQuery): Promise<IAdminPage<IChain, ChainAdminFilterEnum>> {
    const filters = parseFilterKeys(q.filter, Object.values(ChainAdminFilterEnum));
    const conditions = [chainSearch(q.search), ...filters.map((f) => sql.raw(CHAIN_FILTER_SQL[f]))].filter(
      (c): c is SQL => c !== undefined,
    );
    const [rows, [counts]] = await Promise.all([
      this.db
        .select()
        .from(chains)
        .where(conditions.length ? and(...conditions) : undefined)
        .orderBy(asc(chains.name))
        .limit(q.limit)
        .offset(q.offset),
      this.db.execute<Record<string, number>>(sql`select ${filterCountColumns(CHAIN_FILTER_SQL)} from chains ${whereAll(conditions)}`),
    ]);
    return { items: rows.map(this.toIChain), ...splitCounts<ChainAdminFilterEnum>(counts) };
  }

  async update(chainId: string, body: TUpdateChainInput): Promise<IChain> {
    const patch: Partial<typeof chains.$inferInsert> = {};
    if (body.websiteUrl !== undefined) patch.websiteUrl = body.websiteUrl;
    if (body.enabled !== undefined) patch.enabled = body.enabled;
    if (body.heroPosition !== undefined) patch.heroPosition = body.heroPosition;
    if (body.brandColor !== undefined) patch.brandColor = body.brandColor;
    const [updated] = await this.db.transaction(async (tx) => {
      // one chain per paid place: taking a place frees it from its holder
      if (body.heroPosition) {
        await tx
          .update(chains)
          .set({ heroPosition: null })
          .where(and(eq(chains.heroPosition, body.heroPosition), ne(chains.id, chainId)));
      }
      return tx.update(chains).set(patch).where(eq(chains.id, chainId)).returning();
    });
    if (!updated) {
      throw new NotFoundException('Chain not found');
    }
    return this.toIChain(updated);
  }

  async updateAsset(chainId: string, field: 'logoUrl', url: string, logoOnDark?: boolean): Promise<IChain> {
    const [updated] = await this.db
      .update(chains)
      .set({ [field]: url, logoOnDark: logoOnDark ?? false })
      .where(eq(chains.id, chainId))
      .returning();
    if (!updated) {
      throw new NotFoundException('Chain not found');
    }
    return this.toIChain(updated);
  }

  private toIChain(row: typeof chains.$inferSelect): IChain {
    return {
      id: row.id,
      slug: row.slug,
      name: row.name,
      websiteUrl: row.websiteUrl ?? undefined,
      logoUrl: row.logoUrl ?? undefined,
      enabled: row.enabled,
      heroPosition: row.heroPosition ?? undefined,
      brandColor: row.brandColor ?? undefined,
    };
  }
}
