import { Inject, Injectable, NotFoundException } from '@nestjs/common';

import { sql } from 'drizzle-orm';

import { OUT_OF_SCOPE_MAIN_CATEGORY_NAMES } from '@smetka/shared-types';
import type {
  CategoryHintReasonEnum,
  ICategoryConflict,
  IEnglishNameReview,
  IProductNameReview,
  IReviewQueueCounts,
  ISizeOption,
  ISizeReview,
  SizeReviewReasonEnum,
} from '@smetka/shared-types';
import type { TResolveSizeReviewInput } from '@smetka/validation';
import type { TDrizzleDB } from '../database/drizzle.provider.js';

// The listings of each gold product with a category, and the gold products
// whose listings disagree. Live, so a conflict disappears the moment it is
// settled here or by services/ingest/align_gold_categories.py.
const CONFLICTS = sql`
  m as (
    select l.gold_product_id gid, s.id sid, s.category_id cid, s.raw_string, ch.slug
    from silver_products_gold_product l
    join silver_products s on s.id = l.silver_product_id
    join chains ch on ch.id = s.chain_id
    where s.category_id is not null
  ),
  conflicts as (select gid, count(*) n from m group by gid having count(distinct cid) > 1)
`;

// in-scope rows whose brand nobody has decided yet (the Brands tab samples
// them through QualityReviewService's undetermined_brand mode, which skips
// rows already given a verdict, so the count must too)
const UNDECIDED_BRANDS = sql`
  from silver_products s
  left join categories c on c.id = s.category_id
  left join categories pc on pc.id = c.parent_id
  where s.brand_status = 'undetermined'
    and coalesce(pc.name, c.name, '') not in ${[...OUT_OF_SCOPE_MAIN_CATEGORY_NAMES]}
    and not exists (select 1 from quality_reviews q where q.layer = 'silver' and q.product_id = s.id)
`;

// most likely to be a wrong size first (flag_gold_sizes.REASONS)
const SIZE_REASON_ORDER = [
  'value_differs',
  'unit_differs',
  'pack_differs',
  'total_not_split',
  'price_outlier',
  'note_no_size',
  'note',
  'latin_unit',
];

const UNIT_TYPES: Record<'g' | 'ml' | 'count', string> = { g: 'weight', ml: 'volume', count: 'count' };

/** Queues for /admin/to-review: decisions services/ingest left for a
 *  person. Every write here stamps the reviewer on silver rows itself (the
 *  API sets no session actor). */
@Injectable()
export class ReviewQueueService {
  constructor(@Inject('DRIZZLE_DB') private readonly db: TDrizzleDB) {}

  async counts(): Promise<IReviewQueueCounts> {
    const [row] = await this.db.execute<{
      categories: number;
      english_names: number;
      brands: number;
      names: number;
      sizes: number;
    }>(sql`
      with ${CONFLICTS}
      select (select count(*)::int from conflicts) categories,
        (select count(*)::int from silver_products where coalesce(canonical_name_en_review, '') <> '') english_names,
        (select count(*)::int ${UNDECIDED_BRANDS}) brands,
        (select count(*)::int from silver_products where coalesce(canonical_name_review, '') <> '') names,
        (select count(*)::int from gold_size_reviews where resolved_at is null) sizes
    `);
    return {
      categories: row.categories,
      englishNames: row.english_names,
      brands: row.brands,
      names: row.names,
      sizes: row.sizes,
    };
  }

  /** Conflicts the models couldn't settle come first (they have a hint),
   *  then the rest, biggest products first. */
  async categoryConflicts(limit: number, offset: number): Promise<ICategoryConflict[]> {
    const golds = await this.db.execute<{
      id: string;
      name: string;
      category_id: string | null;
      suggested: string | null;
      second_pick: string | null;
      reason: string | null;
    }>(sql`
      with ${CONFLICTS}
      select g.id, g.canonical_name name, g.category_id, h.suggested_category_id suggested,
        h.second_category_id second_pick, h.reason
      from conflicts c
      join gold_products g on g.id = c.gid
      left join gold_category_hints h on h.gold_product_id = g.id
      order by (h.gold_product_id is null), c.n desc, g.canonical_name
      limit ${limit} offset ${offset}
    `);
    const ids = [...golds].map((g) => g.id);
    if (ids.length === 0) return [];

    const members = await this.db.execute<{ gid: string; sid: string; cid: string; raw_string: string; slug: string }>(sql`
      select l.gold_product_id gid, s.id sid, s.category_id cid, s.raw_string, ch.slug
      from silver_products_gold_product l
      join silver_products s on s.id = l.silver_product_id
      join chains ch on ch.id = s.chain_id
      where l.gold_product_id in (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})
        and s.category_id is not null
      order by ch.slug, s.raw_string
    `);
    const paths = await this.categoryPaths();

    return [...golds].map((g) => {
      const own = [...members].filter((m) => m.gid === g.id);
      const votes = new Map<string, number>();
      for (const m of own) votes.set(m.cid, (votes.get(m.cid) ?? 0) + 1);
      return {
        goldProductId: g.id,
        goldName: g.name,
        goldCategoryId: g.category_id ?? undefined,
        members: own.map((m) => ({ silverProductId: m.sid, chainSlug: m.slug, rawString: m.raw_string, categoryId: m.cid })),
        options: [...votes.entries()]
          .map(([categoryId, n]) => ({ categoryId, path: paths.get(categoryId) ?? '(unknown category)', votes: n }))
          .sort((a, b) => b.votes - a.votes || a.path.localeCompare(b.path)),
        suggestedCategoryId: g.suggested ?? undefined,
        secondCategoryId: g.second_pick && g.second_pick !== g.suggested ? g.second_pick : undefined,
        reason: (g.reason as CategoryHintReasonEnum | null) ?? undefined,
      };
    });
  }

  /** Every listing of the gold product, and the gold product, get
   *  `categoryId`; the hint is dropped. */
  async resolveCategoryConflict(goldProductId: string, categoryId: string, reviewerId: string): Promise<{ moved: number }> {
    return this.db.transaction(async (tx) => {
      const [gold] = await tx.execute<{ id: string }>(sql`select id from gold_products where id = ${goldProductId}`);
      if (!gold) throw new NotFoundException('Gold product not found');
      const [category] = await tx.execute<{ id: string }>(sql`select id from categories where id = ${categoryId}`);
      if (!category) throw new NotFoundException('Category not found');

      const moved = await tx.execute<{ id: string }>(sql`
        update silver_products s
        set category_id = ${categoryId}, updated_by = ${reviewerId}, updated_by_provider = null, updated_by_model = null
        from silver_products_gold_product l
        where l.silver_product_id = s.id and l.gold_product_id = ${goldProductId}
          and s.category_id is distinct from ${categoryId}::uuid
        returning s.id
      `);
      await tx.execute(sql`update gold_products set category_id = ${categoryId} where id = ${goldProductId}`);
      await tx.execute(sql`delete from gold_category_hints where gold_product_id = ${goldProductId}`);
      return { moved: [...moved].length };
    });
  }

  /** Rows linked to gold first: those names are what the app shows. */
  async englishNames(limit: number, offset: number): Promise<IEnglishNameReview[]> {
    const rows = await this.db.execute<{
      id: string;
      slug: string;
      raw_string: string;
      canonical_name: string;
      canonical_name_en: string | null;
      confidence: string | null;
      review: string;
      gold_name: string | null;
      members: { chainSlug: string; rawString: string }[] | null;
    }>(sql`
      select s.id, ch.slug, s.raw_string, s.canonical_name, s.canonical_name_en,
        s.canonical_name_en_confidence confidence, s.canonical_name_en_review review, g.canonical_name gold_name,
        (select json_agg(json_build_object('chainSlug', mch.slug, 'rawString', ms.raw_string) order by mch.slug, ms.raw_string)
         from silver_products_gold_product ml
         join silver_products ms on ms.id = ml.silver_product_id
         join chains mch on mch.id = ms.chain_id
         where ml.gold_product_id = g.id and ms.id <> s.id) members
      from silver_products s
      join chains ch on ch.id = s.chain_id
      left join silver_products_gold_product l on l.silver_product_id = s.id
      left join gold_products g on g.id = l.gold_product_id
      where coalesce(s.canonical_name_en_review, '') <> ''
      order by (g.id is null), s.canonical_name_en_confidence nulls first, ch.slug, s.canonical_name
      limit ${limit} offset ${offset}
    `);
    return [...rows].map((r) => ({
      id: r.id,
      chainSlug: r.slug,
      rawString: r.raw_string,
      canonicalName: r.canonical_name,
      canonicalNameEn: r.canonical_name_en ?? undefined,
      confidence: r.confidence === null ? undefined : Number(r.confidence),
      review: r.review,
      goldProductName: r.gold_name ?? undefined,
      goldMembers: r.members ?? [],
    }));
  }

  /** Keeps (or replaces) the English name and clears the flag; a person's
   *  word counts as full confidence. */
  async resolveEnglishName(id: string, reviewerId: string, canonicalNameEn?: string): Promise<{ id: string }> {
    const updated = await this.db.execute<{ id: string }>(sql`
      update silver_products
      set canonical_name_en = coalesce(${canonicalNameEn ?? null}, canonical_name_en),
        canonical_name_en_review = null, canonical_name_en_confidence = 1,
        updated_by = ${reviewerId}, updated_by_provider = null, updated_by_model = null
      where id = ${id}
      returning id
    `);
    if ([...updated].length === 0) throw new NotFoundException('Silver product not found');
    return { id };
  }

  /** Rows linked to gold first, then those the judge model called worse. */
  async productNames(limit: number, offset: number): Promise<IProductNameReview[]> {
    const rows = await this.db.execute<{
      id: string;
      slug: string;
      raw_string: string;
      canonical_name: string;
      review: string;
      gold_name: string | null;
    }>(sql`
      select s.id, ch.slug, s.raw_string, s.canonical_name, s.canonical_name_review review, g.canonical_name gold_name
      from silver_products s
      join chains ch on ch.id = s.chain_id
      left join silver_products_gold_product l on l.silver_product_id = s.id
      left join gold_products g on g.id = l.gold_product_id
      where coalesce(s.canonical_name_review, '') <> ''
      order by (g.id is null), (s.canonical_name_review not like '%llm worse%'), ch.slug, s.canonical_name
      limit ${limit} offset ${offset}
    `);
    return [...rows].map((r) => ({
      id: r.id,
      chainSlug: r.slug,
      rawString: r.raw_string,
      canonicalName: r.canonical_name,
      review: r.review,
      goldProductName: r.gold_name ?? undefined,
    }));
  }

  /** Keeps (or replaces) the Macedonian name and clears the flag. */
  async resolveProductName(id: string, reviewerId: string, canonicalName?: string): Promise<{ id: string }> {
    const updated = await this.db.execute<{ id: string }>(sql`
      update silver_products
      set canonical_name = coalesce(${canonicalName ?? null}, canonical_name),
        canonical_name_review = null,
        updated_by = ${reviewerId}, updated_by_provider = null, updated_by_model = null
      where id = ${id}
      returning id
    `);
    if ([...updated].length === 0) throw new NotFoundException('Silver product not found');
    return { id };
  }

  /** Open size flags: ones with a suggested reading first (quick to
   *  settle), then by how likely the size is wrong, bigger products first. */
  async sizeReviews(limit: number, offset: number): Promise<ISizeReview[]> {
    const golds = await this.db.execute<{
      id: string;
      name: string;
      name_en: string | null;
      reason: string;
      size_value: string | null;
      size_unit: string | null;
      package_size: number;
      options: ISizeOption[];
    }>(sql`
      select g.id, g.canonical_name name, g.canonical_name_en name_en, r.reason, g.size_value, g.size_unit,
        g.package_size, r.options
      from gold_size_reviews r
      join gold_products g on g.id = r.gold_product_id
      where r.resolved_at is null
      order by not (r.options @> '[{"suggested": true}]'),
        array_position(${sql.raw(`array[${SIZE_REASON_ORDER.map((x) => `'${x}'`).join(',')}]`)}, r.reason::text),
        (select count(*) from silver_products_gold_product l where l.gold_product_id = g.id) desc, g.canonical_name
      limit ${limit} offset ${offset}
    `);
    const ids = [...golds].map((g) => g.id);
    if (ids.length === 0) return [];

    const members = await this.db.execute<{
      gid: string;
      sid: string;
      slug: string;
      raw_string: string;
      size_value: string | null;
      size_unit: string | null;
      package_size: number | null;
      price: number | null;
    }>(sql`
      select l.gold_product_id gid, s.id sid, ch.slug, s.raw_string, s.size_value, s.size_unit, s.package_size,
        (select percentile_cont(0.5) within group (order by p.price)
         from raw_products rp join prices p on p.raw_product_id = rp.id where rp.silver_product_id = s.id) price
      from silver_products_gold_product l
      join silver_products s on s.id = l.silver_product_id
      join chains ch on ch.id = s.chain_id
      where l.gold_product_id in (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})
      order by ch.slug, s.raw_string
    `);

    return [...golds].map((g) => ({
      goldProductId: g.id,
      goldName: g.name,
      goldNameEn: g.name_en ?? undefined,
      reason: g.reason as SizeReviewReasonEnum,
      sizeValue: g.size_value === null ? undefined : Number(g.size_value),
      sizeUnit: g.size_unit ?? undefined,
      packageSize: g.package_size,
      options: g.options.map((o) => ({
        ...o,
        pricePerUnit: o.pricePerUnit ?? undefined,
        typicalPerUnit: o.typicalPerUnit ?? undefined,
      })),
      members: [...members]
        .filter((m) => m.gid === g.id)
        .map((m) => ({
          silverProductId: m.sid,
          chainSlug: m.slug,
          rawString: m.raw_string,
          sizeValue: m.size_value === null ? undefined : Number(m.size_value),
          sizeUnit: m.size_unit ?? undefined,
          packageSize: m.package_size ?? 1,
          price: m.price === null ? undefined : Math.round(Number(m.price) * 10) / 10,
        })),
    }));
  }

  /** Sets the chosen size on the gold product (and, with setMembers, on
   *  every listing), takes a new name if given, and marks the flag settled
   *  with what it now sees, so flag_gold_sizes.py leaves it alone until the
   *  size or name changes again. */
  async resolveSizeReview(goldProductId: string, body: TResolveSizeReviewInput, reviewerId: string): Promise<{ members: number }> {
    return this.db.transaction(async (tx) => {
      const [flag] = await tx.execute<{ id: string }>(
        sql`select gold_product_id id from gold_size_reviews where gold_product_id = ${goldProductId}`,
      );
      if (!flag) throw new NotFoundException('Size review not found');

      let members = 0;
      if (body.size) {
        const { value, unit, packageSize } = body.size;
        const unitType = UNIT_TYPES[unit];
        await tx.execute(sql`
          update gold_products set size_value = ${value}, size_unit = ${unit},
            unit_type = ${unitType}::product_unit_type, package_size = ${packageSize}
          where id = ${goldProductId}
        `);
        if (body.setMembers ?? true) {
          const moved = await tx.execute<{ id: string }>(sql`
            update silver_products s
            set size_value = ${value}, size_unit = ${unit}, unit_type = ${unitType}::product_unit_type,
              package_size = ${packageSize},
              updated_by = ${reviewerId}, updated_by_provider = null, updated_by_model = null
            from silver_products_gold_product l
            where l.silver_product_id = s.id and l.gold_product_id = ${goldProductId}
              and (s.size_value is distinct from ${value}::numeric or s.size_unit is distinct from ${unit}
                   or coalesce(s.package_size, 1) <> ${packageSize})
            returning s.id
          `);
          members = [...moved].length;
        }
      }
      if (body.canonicalName || body.canonicalNameEn) {
        await tx.execute(sql`
          update gold_products set canonical_name = coalesce(${body.canonicalName ?? null}, canonical_name),
            canonical_name_en = coalesce(${body.canonicalNameEn ?? null}, canonical_name_en)
          where id = ${goldProductId}
        `);
      }
      // seen_size in the flagger's format: numeric(12,3)'s text, "18.000 g x24"
      await tx.execute(sql`
        update gold_size_reviews r
        set resolved_at = now(), resolved_by = ${reviewerId}, seen_name = g.canonical_name,
          seen_size = coalesce(g.size_value::text || ' ' || g.size_unit || ' x' || g.package_size, 'none')
        from gold_products g
        where g.id = r.gold_product_id and r.gold_product_id = ${goldProductId}
      `);
      return { members };
    });
  }

  private async categoryPaths(): Promise<Map<string, string>> {
    const rows = await this.db.execute<{ id: string; path: string }>(sql`
      select c.id, case when p.name is not null then p.name || ' › ' || c.name else c.name end path
      from categories c left join categories p on p.id = c.parent_id
    `);
    return new Map([...rows].map((r) => [r.id, r.path]));
  }
}
