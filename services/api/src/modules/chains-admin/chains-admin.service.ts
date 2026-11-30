import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import { and, asc, eq, inArray, ne, sql, type SQL } from 'drizzle-orm';

import { ChainAdminFilterEnum } from '@smetka/shared-types';
import type { IAdminPage, IChain, IChainIngestRequest } from '@smetka/shared-types';
import type { TAdminListQuery, TUpdateChainInput } from '@smetka/validation';
import { filterCountColumns, nameSearch, parseFilterKeys, splitCounts, whereAll } from '../../common/search/admin-search.helpers.js';
import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { chains, ingestRuns } from '../database/schema.js';

/** Chains page quick filters, on the unaliased `chains` table */
const CHAIN_FILTER_SQL: Record<ChainAdminFilterEnum, string> = {
  [ChainAdminFilterEnum.Disabled]: 'not chains.enabled',
  [ChainAdminFilterEnum.NoLogo]: 'chains.logo_url is null',
  [ChainAdminFilterEnum.NoImage]: 'chains.image_url is null',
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
    const [row] = await this.db
      .insert(ingestRuns)
      .values({ job: 'manual', status: 'queued', requestedChains: [chain.slug], logFile: 'data/logs/manual_ingest.log' })
      .returning({ id: ingestRuns.id, startedAt: ingestRuns.startedAt });
    return { runId: row.id, chain: chain.slug, status: 'queued', queuedAt: row.startedAt.toISOString() };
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

  async updateAsset(chainId: string, field: 'logoUrl' | 'imageUrl', url: string, logoOnDark?: boolean): Promise<IChain> {
    const [updated] = await this.db
      .update(chains)
      .set(field === 'logoUrl' ? { logoUrl: url, logoOnDark: logoOnDark ?? false } : { imageUrl: url })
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
      imageUrl: row.imageUrl ?? undefined,
      enabled: row.enabled,
      heroPosition: row.heroPosition ?? undefined,
      brandColor: row.brandColor ?? undefined,
    };
  }
}
