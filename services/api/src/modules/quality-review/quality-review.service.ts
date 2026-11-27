import { Inject, Injectable, NotFoundException } from '@nestjs/common';

import { sql } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';

import {
  GoldReviewModeEnum,
  type IGoldProductImage,
  OUT_OF_SCOPE_MAIN_CATEGORY_NAMES,
  QualityReviewLayerEnum,
  QualityReviewVerdictEnum,
  SilverReviewModeEnum,
} from '@smetka/shared-types';
import type { IPage, IReviewGoldMember, IReviewGoldProduct, IReviewSilverProduct } from '@smetka/shared-types';
import { silverSearch } from '../silver-admin/silver-admin.service.js';
import { pageTotal } from '../../common/utils/page.utils.js';
import type { TDrizzleDB } from '../database/drizzle.provider.js';

type TSilverRow = {
  id: string;
  chain_slug: string;
  raw_string: string;
  canonical_name: string;
  brand_name: string | null;
  brand_status: string;
  brand_raw: string | null;
  sale_type: string;
  category_path: string | null;
  size_value: string | null;
  size_unit: string | null;
  package_size: number;
  price: string | null;
  gold_product_id: string | null;
  gold_product_name: string | null;
  member_id: string | null;
  confidence: string | null;
  source: string | null;
  brand_review: string | null;
};

// Shared select list: a silver row with its brand, "Department › Category"
// path, latest price and gold link — everything the review cards show
// beside the raw text.
const SILVER_COLUMNS = sql`
  s.id, ch.slug as chain_slug, s.raw_string, s.canonical_name,
  b.canonical_name as brand_name, s.brand_status, s.brand_raw, s.sale_type,
  case when pc.name is not null then pc.name || ' › ' || c.name else c.name end as category_path,
  s.size_value, s.size_unit, s.package_size,
  (select pp.price from raw_products r join prices pp on pp.raw_product_id = r.id join price_stores ps on ps.price_id = pp.id
    where r.silver_product_id = s.id order by ps.last_seen desc limit 1) as price,
  l.gold_product_id, g.canonical_name as gold_product_name, l.id as member_id, l.confidence, l.source,
  s.brand_review
`;
const SILVER_JOINS = sql`
  from silver_products s
  join chains ch on ch.id = s.chain_id
  left join brands b on b.id = s.brand_id
  left join categories c on c.id = s.category_id
  left join categories pc on pc.id = c.parent_id
  left join silver_products_gold_product l on l.silver_product_id = s.id
  left join gold_products g on g.id = l.gold_product_id
`;

// Spot-check samples for the /admin/review page — gold products with every
// member's silver row and raw text, and silver rows on their own. Reviewed
// products (quality_reviews) are left out so a reviewer never sees the same
// one twice. Samples are shuffled by a hash of the id rather than
// random(), so the order holds still from page to page and Postgres pages it.
@Injectable()
export class QualityReviewService {
  constructor(@Inject('DRIZZLE_DB') private readonly db: TDrizzleDB) {}

  async sampleGold(mode: GoldReviewModeEnum, chainSlug?: string, limit = 20, offset = 0): Promise<IPage<IReviewGoldProduct>> {
    const filters: SQL[] = [
      sql`not exists (select 1 from quality_reviews q where q.layer = 'gold' and q.product_id = gs.g)`,
    ];
    if (chainSlug) filters.push(sql`${chainSlug} = any(gs.chains)`);
    if (mode === GoldReviewModeEnum.LowConfidence) filters.push(sql`gs.min_confidence < 0.7`);
    if (mode === GoldReviewModeEnum.CrossChain || mode === GoldReviewModeEnum.PriceSpread || mode === GoldReviewModeEnum.MostChains) {
      filters.push(sql`cardinality(gs.chains) >= 2`);
    }
    if (mode === GoldReviewModeEnum.PriceSpread) filters.push(sql`gs.max_price / nullif(gs.min_price, 0) > 2`);

    // price columns are only computed when the mode needs them — the
    // latest-price lookup per member is the expensive part
    const needPrices = mode === GoldReviewModeEnum.PriceSpread;
    const ids = await this.db.execute<{ g: string; total_count: number }>(sql`
      with gs as (
        select l.gold_product_id g, array_agg(distinct ch.slug) chains, min(l.confidence) min_confidence
          ${needPrices ? sql`, max(px.p) max_price, min(px.p) min_price` : sql``}
        from silver_products_gold_product l
        join silver_products s on s.id = l.silver_product_id
        join chains ch on ch.id = s.chain_id
        ${
          needPrices
            ? sql`left join lateral (select coalesce(pp.regular_price, pp.price) p from raw_products r
                   join prices pp on pp.raw_product_id = r.id join price_stores ps on ps.price_id = pp.id
                   where r.silver_product_id = s.id and pp.price > 5 order by ps.last_seen desc limit 1) px on true`
            : sql``
        }
        group by l.gold_product_id
        having count(*) >= 2
      )
      select gs.g, count(*) over ()::int as total_count from gs
      join gold_products gp on gp.id = gs.g
      left join categories gc on gc.id = gp.category_id
      left join categories gpc on gpc.id = gc.parent_id
      where coalesce(gpc.name, gc.name, '') not in ${[...OUT_OF_SCOPE_MAIN_CATEGORY_NAMES]}
        and ${sql.join(filters, sql` and `)}
      order by ${mode === GoldReviewModeEnum.MostChains ? sql`cardinality(gs.chains) desc, gs.g` : sql`md5(gs.g::text)`}
      limit ${limit} offset ${offset}
    `);
    const goldIds = [...ids].map((r) => r.g);
    const total = await pageTotal(ids, offset, () => this.sampleGold(mode, chainSlug, 1, 0));
    if (goldIds.length === 0) return { items: [], total };

    const golds = await this.db.execute<{
      id: string;
      canonical_name: string;
      brand_name: string | null;
      category_path: string | null;
      size_value: string | null;
      size_unit: string | null;
      package_size: number;
    }>(sql`
      select g.id, g.canonical_name, b.canonical_name brand_name,
        case when pc.name is not null then pc.name || ' › ' || c.name else c.name end category_path,
        g.size_value, g.size_unit, g.package_size
      from gold_products g
      left join brands b on b.id = g.brand_id
      left join categories c on c.id = g.category_id
      left join categories pc on pc.id = c.parent_id
      where g.id in ${goldIds}
    `);
    const members = await this.db.execute<TSilverRow>(sql`
      select ${SILVER_COLUMNS} ${SILVER_JOINS} where l.gold_product_id in ${goldIds}
      order by ch.slug, s.raw_string
    `);

    const imageRows = await this.db.execute<{
      id: string;
      gold_product_id: string;
      url: string;
      position: number;
      source: string;
      source_url: string | null;
    }>(sql`
      select id, gold_product_id, url, position, source, source_url from gold_product_images
      where gold_product_id in ${goldIds} order by position, created_at
    `);
    const imagesByGold = new Map<string, IGoldProductImage[]>();
    for (const img of imageRows) {
      const list = imagesByGold.get(img.gold_product_id) ?? [];
      list.push({ id: img.id, url: img.url, position: img.position, source: img.source, sourceUrl: img.source_url ?? undefined });
      imagesByGold.set(img.gold_product_id, list);
    }

    const byGold = new Map<string, IReviewGoldMember[]>();
    for (const row of members) {
      const list = byGold.get(row.gold_product_id!) ?? [];
      list.push({
        ...this.toSilver(row),
        memberId: row.member_id!,
        confidence: Number(row.confidence),
        source: row.source ?? '',
      });
      byGold.set(row.gold_product_id!, list);
    }

    const goldById = new Map([...golds].map((g) => [g.id, g]));
    const items = goldIds
      .map((id) => goldById.get(id))
      .filter((g): g is NonNullable<typeof g> => g !== undefined)
      .map((g) => {
        const list = byGold.get(g.id) ?? [];
        const prices = list.map((m) => Number(m.price)).filter((p) => p > 5);
        return {
          id: g.id,
          canonicalName: g.canonical_name,
          brandName: g.brand_name ?? undefined,
          categoryPath: g.category_path ?? undefined,
          size: this.formatSize(g.size_value, g.size_unit, g.package_size),
          chainCount: new Set(list.map((m) => m.chainSlug)).size,
          priceRatio: prices.length >= 2 ? Math.max(...prices) / Math.min(...prices) : undefined,
          images: imagesByGold.get(g.id) ?? [],
          members: list,
        };
      });
    return { items, total };
  }

  async sampleSilver(
    mode: SilverReviewModeEnum,
    chainSlug?: string,
    limit = 30,
    offset = 0,
    search?: string,
  ): Promise<IPage<IReviewSilverProduct>> {
    const doubts = mode === SilverReviewModeEnum.BrandDoubt;
    const filters: SQL[] = [
      // a brand doubt stays until settled, even on a row reviewed before
      doubts ? sql`s.brand_review is not null` : sql`not exists (select 1 from quality_reviews q where q.layer = 'silver' and q.product_id = s.id)`,
      // out-of-scope departments stop at silver by design — nothing to review
      sql`coalesce(pc.name, c.name, '') not in ${[...OUT_OF_SCOPE_MAIN_CATEGORY_NAMES]}`,
    ];
    if (chainSlug) filters.push(sql`ch.slug = ${chainSlug}`);
    const searched = silverSearch(search);
    if (searched) filters.push(searched);
    if (mode === SilverReviewModeEnum.UndeterminedBrand) filters.push(sql`s.brand_status = 'undetermined'`);
    if (mode === SilverReviewModeEnum.Unmatched) filters.push(sql`l.id is null`);
    if (mode === SilverReviewModeEnum.UndeterminedSaleType) filters.push(sql`s.sale_type = 'undetermined'`);

    const rows = await this.db.execute<TSilverRow & { total_count: number }>(sql`
      select count(*) over ()::int as total_count, ${SILVER_COLUMNS} ${SILVER_JOINS}
      where ${sql.join(filters, sql` and `)}
      order by ${doubts ? sql`b.canonical_name, s.raw_string` : sql`md5(s.id::text)`} limit ${limit} offset ${offset}
    `);
    return {
      items: [...rows].map((r) => this.toSilver(r)),
      total: await pageTotal(rows, offset, () => this.sampleSilver(mode, chainSlug, 1, 0, search)),
    };
  }

  async markReviewed(
    layer: QualityReviewLayerEnum,
    productId: string,
    verdict: QualityReviewVerdictEnum,
    reviewerId: string,
    note?: string,
  ): Promise<{ productId: string; verdict: QualityReviewVerdictEnum }> {
    await this.db.execute(sql`
      insert into quality_reviews (layer, product_id, verdict, note, reviewed_by)
      values (${layer}, ${productId}, ${verdict}, ${note ?? null}, ${reviewerId})
      on conflict (layer, product_id) do update
        set verdict = excluded.verdict, note = excluded.note,
            reviewed_by = excluded.reviewed_by, reviewed_at = now(), model = null
    `);
    // a person looked at the row: its brand doubt is settled too
    if (layer === QualityReviewLayerEnum.Silver) {
      await this.db.execute(sql`
        update silver_products set brand_review = null, updated_by = ${reviewerId}::uuid,
          updated_by_provider = null, updated_by_model = null
        where id = ${productId}::uuid and brand_review is not null`);
    }
    return { productId, verdict };
  }

  /** move one silver row to another category, with the reviewer recorded
   *  as the actor — the same write path CategoryReviewService.approve()
   *  uses. Its gold product follows once every member agrees. */
  async setSilverCategory(silverId: string, categoryId: string, reviewerId: string): Promise<IReviewSilverProduct> {
    await this.db.transaction(async (tx) => {
      await tx.execute(sql`
        update silver_products set category_id = ${categoryId}::uuid, updated_by = ${reviewerId}::uuid,
          updated_by_provider = null, updated_by_model = null
        where id = ${silverId}::uuid`);
      await tx.execute(sql`
        update gold_products g set category_id = ${categoryId}::uuid
        where g.id in (select gold_product_id from silver_products_gold_product where silver_product_id = ${silverId}::uuid)
        and not exists (
          select 1 from silver_products_gold_product l join silver_products sp on sp.id = l.silver_product_id
          where l.gold_product_id = g.id and sp.category_id is distinct from ${categoryId}::uuid)`);
    });
    const rows = await this.db.execute<TSilverRow>(sql`select ${SILVER_COLUMNS} ${SILVER_JOINS} where s.id = ${silverId}::uuid`);
    const [row] = [...rows];
    if (!row) throw new NotFoundException('Silver product not found');
    return this.toSilver(row);
  }

  async reviewCounts(): Promise<Record<string, number>> {
    const rows = await this.db.execute<{ layer: string; verdict: string; n: number }>(sql`
      select layer, verdict, count(*)::int n from quality_reviews group by layer, verdict
    `);
    return Object.fromEntries([...rows].map((r) => [`${r.layer}_${r.verdict}`, r.n]));
  }

  private toSilver(row: TSilverRow): IReviewSilverProduct {
    return {
      id: row.id,
      chainSlug: row.chain_slug,
      rawString: row.raw_string,
      canonicalName: row.canonical_name,
      brandName: row.brand_name ?? undefined,
      brandStatus: row.brand_status,
      brandRaw: row.brand_raw ?? undefined,
      saleType: row.sale_type,
      categoryPath: row.category_path ?? undefined,
      size: this.formatSize(row.size_value, row.size_unit, row.package_size),
      price: row.price,
      goldProductId: row.gold_product_id ?? undefined,
      goldProductName: row.gold_product_name ?? undefined,
      brandReview: row.brand_review ?? undefined,
    };
  }

  private formatSize(value: string | null, unit: string | null, pack: number): string | undefined {
    if (value == null || !unit) return pack > 1 ? `${pack} pack` : undefined;
    const size = `${Number(value)}${unit}`;
    return pack > 1 ? `${pack} × ${size}` : size;
  }
}
