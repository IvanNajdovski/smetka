import { Inject, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { AdminCollectionViewEnum } from '@smetka/shared-types';
import type { IAdminCollection, IAdminCollectionProduct, IAdminPage } from '@smetka/shared-types';
import type { TAdminCollectionProductsQuery } from '@smetka/validation';

import { nameSearch } from '../../common/search/admin-search.helpers.js';
import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { COLLECTION_BY_SLUG, type ICollectionDefinition } from '../landing/collections.constants.js';
import { collectionRuleIds } from '../landing/collections.queries.js';
import { CollectionsService } from '../landing/collections.service.js';
import { LandingService } from '../landing/landing.service.js';

@Injectable()
export class CollectionsAdminService {
  constructor(
    @Inject('DRIZZLE_DB') private readonly db: TDrizzleDB,
    private readonly collections: CollectionsService,
    private readonly landing: LandingService,
  ) {}

  /** every collection as the site shows it, with how many products were added and taken out */
  async list(): Promise<IAdminCollection[]> {
    const [{ items }, corrections] = await Promise.all([this.collections.list(), this.correctionCounts()]);
    return items.map((c) => ({ ...c, added: corrections.get(c.slug)?.added ?? 0, removed: corrections.get(c.slug)?.removed ?? 0 }));
  }

  /** one collection's released products: by rule, with the admin's corrections */
  async products(slug: string, query: TAdminCollectionProductsQuery): Promise<IAdminPage<IAdminCollectionProduct>> {
    const collection = this.definition(slug);
    const withOverrides = await this.landing.hasCollectionCorrections();
    const view = query.view as AdminCollectionViewEnum;
    const overrides = withOverrides
      ? sql`select gold_product_id, included from collection_products where collection_slug = ${slug}`
      : sql`select null::uuid as gold_product_id, null::boolean as included where false`;
    const inView = {
      [AdminCollectionViewEnum.In]: sql`((r.id is not null and o.included is distinct from false) or o.included)`,
      [AdminCollectionViewEnum.Added]: sql`o.included`,
      [AdminCollectionViewEnum.Removed]: sql`o.included = false`,
      [AdminCollectionViewEnum.All]: sql`true`,
    }[view];
    const search = nameSearch(query.search, [
      (p) => sql`g.canonical_name ilike ${p}`,
      (p) => sql`g.canonical_name_en ilike ${p}`,
    ]);
    const rows = await this.db.execute<{
      id: string; name: string; name_en: string | null; image_url: string | null; category: string | null;
      department: string | null; by_rule: boolean; included: boolean | null; total: number;
    }>(sql`
      with r as ${collectionRuleIds(collection)}, o as (${overrides})
      select g.id, g.canonical_name as name, g.canonical_name_en as name_en, g.image_url, c.name as category,
             d.name as department, r.id is not null as by_rule, o.included, count(*) over ()::int as total
      from gold_products g
      left join categories c on c.id = g.category_id
      left join categories d on d.id = coalesce(c.parent_id, c.id)
      left join r on r.id = g.id
      left join o on o.gold_product_id = g.id
      where g.status = 'released' and ${inView} ${search ? sql`and ${search}` : sql``}
      order by o.included is null, d.name, g.canonical_name, g.id
      limit ${query.limit} offset ${query.offset}`);
    const items = Array.from(rows).map((r) => ({
      goldProductId: r.id,
      name: r.name,
      nameEn: r.name_en ?? undefined,
      imageUrl: r.image_url ?? undefined,
      category: r.category ?? undefined,
      department: r.department ?? undefined,
      byRule: r.by_rule,
      override: r.included ?? undefined,
      inCollection: r.included ?? r.by_rule,
    }));
    const total = items.length ? rows[0].total : query.offset === 0 ? 0 : (await this.products(slug, { ...query, offset: 0, limit: 1 })).total;
    return { items, total, filterCounts: {} };
  }

  /** add (true) or take out (false); a correction that matches the rule is dropped instead */
  async setOverride(slug: string, goldProductId: string, included: boolean, userId: string): Promise<IAdminCollectionProduct> {
    const collection = this.definition(slug);
    await this.requireTable();
    const [product] = await this.db.execute<{ by_rule: boolean }>(sql`
      select exists (select 1 from ${collectionRuleIds(collection)} r where r.id = g.id) as by_rule
      from gold_products g where g.id = ${goldProductId}::uuid`);
    if (!product) throw new NotFoundException('Product not found');
    if (product.by_rule === included) {
      await this.db.execute(sql`delete from collection_products where collection_slug = ${slug} and gold_product_id = ${goldProductId}::uuid`);
    } else {
      await this.db.execute(sql`
        insert into collection_products (collection_slug, gold_product_id, included, created_by)
        values (${slug}, ${goldProductId}::uuid, ${included}, ${userId}::uuid)
        on conflict (collection_slug, gold_product_id) do update
          set included = excluded.included, created_by = excluded.created_by, created_at = now()`);
    }
    this.collections.forget(slug);
    return this.one(slug, goldProductId);
  }

  async clearOverride(slug: string, goldProductId: string): Promise<void> {
    this.definition(slug);
    await this.requireTable();
    await this.db.execute(sql`delete from collection_products where collection_slug = ${slug} and gold_product_id = ${goldProductId}::uuid`);
    this.collections.forget(slug);
  }

  private async one(slug: string, goldProductId: string): Promise<IAdminCollectionProduct> {
    const collection = this.definition(slug);
    const [r] = await this.db.execute<{ id: string; name: string; name_en: string | null; image_url: string | null; by_rule: boolean; included: boolean | null }>(sql`
      select g.id, g.canonical_name as name, g.canonical_name_en as name_en, g.image_url,
             exists (select 1 from ${collectionRuleIds(collection)} r where r.id = g.id) as by_rule,
             (select included from collection_products where collection_slug = ${slug} and gold_product_id = g.id) as included
      from gold_products g where g.id = ${goldProductId}::uuid`);
    return {
      goldProductId: r.id,
      name: r.name,
      nameEn: r.name_en ?? undefined,
      imageUrl: r.image_url ?? undefined,
      byRule: r.by_rule,
      override: r.included ?? undefined,
      inCollection: r.included ?? r.by_rule,
    };
  }

  private async correctionCounts(): Promise<Map<string, { added: number; removed: number }>> {
    if (!(await this.landing.hasCollectionCorrections())) return new Map();
    const rows = await this.db.execute<{ slug: string; added: number; removed: number }>(sql`
      select collection_slug as slug, count(*) filter (where included)::int as added, count(*) filter (where not included)::int as removed
      from collection_products group by collection_slug`);
    return new Map(Array.from(rows).map((r) => [r.slug, { added: r.added, removed: r.removed }]));
  }

  private definition(slug: string): ICollectionDefinition {
    const collection = COLLECTION_BY_SLUG.get(slug);
    if (!collection) throw new NotFoundException('Collection not found');
    return collection;
  }

  private async requireTable(): Promise<void> {
    if (!(await this.landing.hasCollectionCorrections())) {
      throw new ServiceUnavailableException('Apply migration 0106 (collection_products) first');
    }
  }
}
