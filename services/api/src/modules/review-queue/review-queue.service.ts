import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import { sql, type SQL } from 'drizzle-orm';

import { OUT_OF_SCOPE_MAIN_CATEGORY_NAMES, StoreHoursReasonEnum } from '@smetka/shared-types';
import type {
  CategoryHintReasonEnum,
  ICategoryConflict,
  IEnglishNameReview,
  IAdminPage,
  IHeldGold,
  IStoreHoursReviewItem,
  ITaxNumberReviewItem,
  IListingCheckGroup,
  IListingCheckMember,
  IPage,
  ListingCheckStatusEnum,
  IProductNameReview,
  IReviewQueueCounts,
  ISizeOption,
  ISizeReview,
  SizeReviewReasonEnum,
} from '@smetka/shared-types';
import type { TResolveListingCheckInput, TResolveSizeReviewInput, TResolveTaxNumberInput, TReviewQueueQuery, TSetStoreHoursInput } from '@smetka/validation';
import { STORE_HOURS_CTE, STORE_HOURS_OPEN, STORE_HOURS_ORDER, toDays } from './store-hours.queries.js';
import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { BROKEN_IMAGE_URL, MISSING_IMAGE_DEPARTMENTS } from '../catalog-admin/catalog-admin.constants.js';
import { splitListing } from '../../common/gold-links/gold-links.helpers.js';
import { whereAll } from '../../common/search/admin-search.helpers.js';
import { goldSearch } from '../gold-admin/gold-admin.service.js';
import { silverSearch } from '../silver-admin/silver-admin.service.js';
import { pageTotal } from '../../common/utils/page.utils.js';
import { AUDIT_MIN_SCORE, LIVE_FINDING } from '../gold-audit/gold-audit.service.js';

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

// listings linked to gold that release_gold.py flagged or hasn't checked
const OPEN_LISTINGS = sql`
  from silver_products s
  join silver_products_gold_product l on l.silver_product_id = s.id
  where s.check_status in ('pending', 'flagged')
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
/** a queue's search (any name, either script; silver row `s`, its brand
 *  `b`) and chain (`ch`) */
const silverQueueFilters = (q: TReviewQueueQuery): SQL[] =>
  [silverSearch(q.search), q.chain ? sql`ch.slug = ${q.chain}` : undefined].filter((c): c is SQL => c !== undefined);

/** a number and chain nobody approved or rejected yet, over all its cash registers */
const OPEN_TAX_NUMBERS = sql`select t.tax_number, t.chain_id, count(*)::int registers, max(t.matched_items)::int matched_items,
    bool_and(t.by_ai) by_ai, max(t.last_seen_at) last_seen_at,
    array_remove(array_agg(distinct t.header), null) headers
  from tax_number_sightings t
  where not exists (select 1 from chain_tax_numbers k where k.tax_number = t.tax_number)
  group by t.tax_number, t.chain_id having count(t.rejected_at) = 0`;

/** one page of the query with limit 1 and offset 0, for pageTotal() */
const firstRow = (q: TReviewQueueQuery): TReviewQueueQuery => ({ ...q, limit: 1, offset: 0 });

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
      listings: number;
      held_gold: number;
      images: number;
      missing_images: number;
      broken_images: number;
      store_hours: number;
      tax_numbers: number;
      copyright_images: number;
      image_checks: number;
      brand_images: number;
      brand_doubts: number;
      duplicates: number;
      audit: number;
    }>(sql`
      with ${CONFLICTS}
      select (select count(*)::int from conflicts) categories,
        (select count(*)::int from silver_products where coalesce(canonical_name_en_review, '') <> '') english_names,
        (select count(*)::int ${UNDECIDED_BRANDS}) brands,
        (select count(*)::int from silver_products where coalesce(canonical_name_review, '') <> '') names,
        (select count(*)::int from gold_size_reviews where resolved_at is null) sizes,
        (select count(*)::int ${OPEN_LISTINGS}) listings,
        (select count(*)::int from gold_products where status = 'pending') held_gold,
        (select count(distinct gold_product_id)::int from gold_image_suggestions where status = 'pending') images,
        (with recursive tree as (
           select id from categories where parent_id is null
             and name_en in (${sql.join(Object.values(MISSING_IMAGE_DEPARTMENTS).map((r) => sql`${r}`), sql`, `)})
           union all select c.id from categories c join tree on c.parent_id = tree.id)
         select count(*)::int from gold_products g join tree on tree.id = g.category_id
         where g.brand_id is null
           and not exists (select 1 from gold_product_images i where i.gold_product_id = g.id)) missing_images,
        (select count(*)::int from gold_product_images where replace_reason is not null) copyright_images,
        (select count(*)::int from gold_image_checks where status = 'pending' and gold_image_id is not null) image_checks,
        (select count(distinct i.gold_product_id)::int from gold_product_images i where ${BROKEN_IMAGE_URL}) broken_images,
        (with ${STORE_HOURS_CTE} select count(*)::int from store_hours where ${STORE_HOURS_OPEN}) store_hours,
        (select count(*)::int from (${OPEN_TAX_NUMBERS}) t) tax_numbers,
        (select count(distinct brand_id)::int from brand_image_suggestions where status = 'pending') brand_images,
        (select count(*)::int from silver_products s
           left join categories c on c.id = s.category_id left join categories pc on pc.id = c.parent_id
           where s.brand_review is not null
             and coalesce(pc.name, c.name, '') not in ${[...OUT_OF_SCOPE_MAIN_CATEGORY_NAMES]}) brand_doubts,
        (select count(*)::int from gold_merge_candidates mc where mc.status = 'pending'
           and (select count(*) from gold_merge_candidate_members m where m.merge_candidate_id = mc.id) >= 2) duplicates,
        (select count(*)::int from gold_audit_findings f where f.status = 'open' and f.score >= ${AUDIT_MIN_SCORE}
           and ${LIVE_FINDING}) audit
    `);
    return {
      categories: row.categories,
      englishNames: row.english_names,
      brands: row.brands,
      names: row.names,
      sizes: row.sizes,
      listings: row.listings,
      heldGold: row.held_gold,
      images: row.images,
      missingImages: row.missing_images,
      brokenImages: row.broken_images,
      storeHours: row.store_hours,
      taxNumbers: row.tax_numbers,
      copyrightImages: row.copyright_images,
      imageChecks: row.image_checks,
      brandImages: row.brand_images,
      brandDoubts: row.brand_doubts,
      duplicates: row.duplicates,
      audit: row.audit,
    };
  }

  /** Conflicts the models couldn't settle come first (they have a hint),
   *  then the rest, biggest products first. */
  async categoryConflicts(limit: number, offset: number): Promise<IPage<ICategoryConflict>> {
    const golds = await this.db.execute<{
      id: string;
      name: string;
      category_id: string | null;
      suggested: string | null;
      second_pick: string | null;
      reason: string | null;
      total_count: number;
    }>(sql`
      with ${CONFLICTS}
      select count(*) over ()::int as total_count, g.id, g.canonical_name name, g.category_id, h.suggested_category_id suggested,
        h.second_category_id second_pick, h.reason
      from conflicts c
      join gold_products g on g.id = c.gid
      left join gold_category_hints h on h.gold_product_id = g.id
      order by (h.gold_product_id is null), c.n desc, g.canonical_name
      limit ${limit} offset ${offset}
    `);
    const ids = [...golds].map((g) => g.id);
    if (ids.length === 0) return { items: [], total: await pageTotal(golds, offset, () => this.categoryConflicts(1, 0)) };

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

    const items = [...golds].map((g) => {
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
    return { items, total: await pageTotal(golds, offset, () => this.categoryConflicts(1, 0)) };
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
  async englishNames(q: TReviewQueueQuery): Promise<IPage<IEnglishNameReview>> {
    const { limit, offset } = q;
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
      total_count: number;
    }>(sql`
      select count(*) over ()::int as total_count, s.id, ch.slug, s.raw_string, s.canonical_name, s.canonical_name_en,
        s.canonical_name_en_confidence confidence, s.canonical_name_en_review review, g.canonical_name gold_name,
        (select json_agg(json_build_object('chainSlug', mch.slug, 'rawString', ms.raw_string) order by mch.slug, ms.raw_string)
         from silver_products_gold_product ml
         join silver_products ms on ms.id = ml.silver_product_id
         join chains mch on mch.id = ms.chain_id
         where ml.gold_product_id = g.id and ms.id <> s.id) members
      from silver_products s
      join chains ch on ch.id = s.chain_id
      left join brands b on b.id = s.brand_id
      left join silver_products_gold_product l on l.silver_product_id = s.id
      left join gold_products g on g.id = l.gold_product_id
      ${whereAll([sql`coalesce(s.canonical_name_en_review, '') <> ''`, ...silverQueueFilters(q)])}
      order by (g.id is null), s.canonical_name_en_confidence nulls first, ch.slug, s.canonical_name
      limit ${limit} offset ${offset}
    `);
    const items = [...rows].map((r) => ({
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
    return { items, total: await pageTotal(rows, offset, () => this.englishNames(firstRow(q))) };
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
  async productNames(q: TReviewQueueQuery): Promise<IPage<IProductNameReview>> {
    const { limit, offset } = q;
    const rows = await this.db.execute<{
      id: string;
      slug: string;
      raw_string: string;
      canonical_name: string;
      review: string;
      gold_name: string | null;
      total_count: number;
    }>(sql`
      select count(*) over ()::int as total_count, s.id, ch.slug, s.raw_string, s.canonical_name, s.canonical_name_review review, g.canonical_name gold_name
      from silver_products s
      join chains ch on ch.id = s.chain_id
      left join brands b on b.id = s.brand_id
      left join silver_products_gold_product l on l.silver_product_id = s.id
      left join gold_products g on g.id = l.gold_product_id
      ${whereAll([sql`coalesce(s.canonical_name_review, '') <> ''`, ...silverQueueFilters(q)])}
      order by (g.id is null), (s.canonical_name_review not like '%llm worse%'), ch.slug, s.canonical_name
      limit ${limit} offset ${offset}
    `);
    const items = [...rows].map((r) => ({
      id: r.id,
      chainSlug: r.slug,
      rawString: r.raw_string,
      canonicalName: r.canonical_name,
      review: r.review,
      goldProductName: r.gold_name ?? undefined,
    }));
    return { items, total: await pageTotal(rows, offset, () => this.productNames(firstRow(q))) };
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
  async sizeReviews(limit: number, offset: number): Promise<IPage<ISizeReview>> {
    const golds = await this.db.execute<{
      id: string;
      name: string;
      name_en: string | null;
      reason: string;
      size_value: string | null;
      size_unit: string | null;
      package_size: number;
      options: ISizeOption[];
      total_count: number;
    }>(sql`
      select count(*) over ()::int as total_count, g.id, g.canonical_name name, g.canonical_name_en name_en, r.reason, g.size_value, g.size_unit,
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
    if (ids.length === 0) return { items: [], total: await pageTotal(golds, offset, () => this.sizeReviews(1, 0)) };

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

    const items = [...golds].map((g) => ({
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
    return { items, total: await pageTotal(golds, offset, () => this.sizeReviews(1, 0)) };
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

  /** Flagged listings first (the checks found something), then the ones
   *  not checked yet; listings of live gold products before held ones. */
  /** Gold products with listings waiting, one item per product: any
   *  flagged listing first, then products not released yet, the most
   *  recently checked first. `blocker` keeps products with an open listing
   *  flagged for that reason; filterCounts counts products per reason. */
  async listingChecks(q: TReviewQueueQuery): Promise<IAdminPage<IListingCheckGroup>> {
    const base = [sql`s.check_status in ('pending', 'flagged')`, ...silverQueueFilters(q)];
    const picked = q.blocker ? [...base, sql`${q.blocker} = any(s.check_blockers)`] : base;
    const OPEN = sql`from silver_products s
      join silver_products_gold_product l on l.silver_product_id = s.id
      join chains ch on ch.id = s.chain_id
      left join brands b on b.id = s.brand_id`;
    const [rows, counts] = await Promise.all([
      this.db.execute<{
        gid: string;
        name: string;
        name_en: string | null;
        brand: string | null;
        category_id: string | null;
        size_value: string | null;
        size_unit: string | null;
        package_size: number;
        image_url: string | null;
        status: string;
        total_count: number;
      }>(sql`
        with open as (
          select l.gold_product_id gid, bool_or(s.check_status = 'flagged') flagged, max(s.checked_at) checked
          ${OPEN} ${whereAll(picked)} group by 1)
        select count(*) over ()::int as total_count, g.id gid, g.canonical_name name, g.canonical_name_en name_en,
          gb.canonical_name brand, g.category_id, g.size_value, g.size_unit, g.package_size, g.image_url, g.status
        from open o
        join gold_products g on g.id = o.gid
        left join brands gb on gb.id = g.brand_id
        order by not o.flagged, g.status <> 'released', o.checked desc nulls last, g.canonical_name, g.id
        limit ${q.limit} offset ${q.offset}`),
      this.db.execute<{ blocker: string; n: number }>(sql`
        select cb blocker, count(distinct l.gold_product_id)::int n
        ${OPEN} cross join lateral unnest(s.check_blockers) cb ${whereAll(base)} group by 1`),
    ]);
    const list = [...rows];
    const filterCounts = Object.fromEntries([...counts].map((c) => [c.blocker, c.n]));
    if (list.length === 0) {
      return { items: [], total: await pageTotal(list, q.offset, () => this.listingChecks(firstRow(q))), filterCounts };
    }
    const members = await this.members(list.map((r) => r.gid));
    const paths = await this.categoryPaths();
    const isOpen = (m: IListingCheckMember) => m.checkStatus === 'pending' || m.checkStatus === 'flagged';
    const items = list.map((r) => {
      const all = members.filter((m) => m.gid === r.gid).map((m) => this.stripGid(m));
      return {
        goldProductId: r.gid,
        goldName: r.name,
        goldNameEn: r.name_en ?? undefined,
        goldBrandName: r.brand ?? undefined,
        goldCategoryPath: r.category_id ? paths.get(r.category_id) : undefined,
        goldSizeValue: r.size_value === null ? undefined : Number(r.size_value),
        goldSizeUnit: r.size_unit ?? undefined,
        goldPackageSize: r.package_size,
        goldImageUrl: r.image_url ?? undefined,
        goldReleased: r.status === 'released',
        // flagged ones first
        open: all.filter(isOpen).sort((x, y) => Number(y.checkStatus === 'flagged') - Number(x.checkStatus === 'flagged')),
        others: all.filter((m) => !isOpen(m)),
      };
    });
    return { items, total: await pageTotal(list, q.offset, () => this.listingChecks(firstRow(q))), filterCounts };
  }

  /** Approve: the listing shows in the app from now on. Split: it moves to
   *  a new gold product of its own (pending until complete, like any new
   *  one), recorded as a rejected pair so no merge pass puts it back. */
  async resolveListingCheck(
    silverProductId: string,
    body: TResolveListingCheckInput,
    reviewerId: string,
  ): Promise<{ id: string; goldProductId: string }> {
    return this.db.transaction(async (tx) => {
      const [link] = await tx.execute<{ gid: string }>(sql`
        select gold_product_id gid from silver_products_gold_product where silver_product_id = ${silverProductId}
      `);
      if (!link) throw new NotFoundException('Listing is not in a gold product');
      let goldProductId = link.gid;
      if (body.action === 'split') {
        // its own gold product, a manual link and a rejected pair (shared with the Gold page's unlink)
        ({ goldProductId } = await splitListing(tx, silverProductId));
      }
      // after the relink: its trigger sets the row back to pending
      await tx.execute(sql`
        update silver_products set check_status = 'checked', check_blockers = null, checked_at = now(),
          updated_by = ${reviewerId}, updated_by_provider = null, updated_by_model = null
        where id = ${silverProductId}
      `);
      return { id: silverProductId, goldProductId };
    });
  }

  /** New gold products not released yet, the closest to release first.
   *  `blocker` keeps one release blocker; `chain` products with a listing
   *  there; filterCounts counts products per blocker. */
  async heldGold(q: TReviewQueueQuery): Promise<IAdminPage<IHeldGold>> {
    const base = [
      sql`g.status = 'pending'`,
      goldSearch(q.search),
      q.chain
        ? sql`exists (select 1 from silver_products_gold_product l join silver_products s on s.id = l.silver_product_id
                      join chains ch on ch.id = s.chain_id where l.gold_product_id = g.id and ch.slug = ${q.chain})`
        : undefined,
    ];
    const picked = q.blocker ? [...base, sql`${q.blocker} = any(g.release_blockers)`] : base;
    const FROM = sql`from gold_products g left join brands b on b.id = g.brand_id`;
    const [rows, counts] = await Promise.all([
      this.db.execute<{
        id: string;
        name: string;
        name_en: string | null;
        image_url: string | null;
        blockers: string[] | null;
        total_count: number;
      }>(sql`
        select count(*) over ()::int as total_count, g.id, g.canonical_name name, g.canonical_name_en name_en, g.image_url,
          g.release_blockers blockers
        ${FROM} ${whereAll(picked)}
        order by coalesce(cardinality(g.release_blockers), 99), g.canonical_name, g.id
        limit ${q.limit} offset ${q.offset}`),
      this.db.execute<{ blocker: string; n: number }>(sql`
        select cb blocker, count(*)::int n ${FROM} cross join lateral unnest(g.release_blockers) cb ${whereAll(base)} group by 1`),
    ]);
    const list = [...rows];
    const filterCounts = Object.fromEntries([...counts].map((c) => [c.blocker, c.n]));
    if (list.length === 0) {
      return { items: [], total: await pageTotal(list, q.offset, () => this.heldGold(firstRow(q))), filterCounts };
    }
    const members = await this.members(list.map((r) => r.id));
    const items = list.map((r) => ({
      goldProductId: r.id,
      goldName: r.name,
      goldNameEn: r.name_en ?? undefined,
      imageUrl: r.image_url ?? undefined,
      blockers: r.blockers ?? [],
      members: members.filter((m) => m.gid === r.id).map((m) => this.stripGid(m)),
    }));
    return { items, total: await pageTotal(list, q.offset, () => this.heldGold(firstRow(q))), filterCounts };
  }

  /** To review > Store hours: stores whose opening hours need a person,
   *  disagreements first. `blocker` picks one reason (Done finds stores
   *  already entered); counts per reason feed the chips. */
  async storeHours(q: TReviewQueueQuery): Promise<IAdminPage<IStoreHoursReviewItem>> {
    const term = q.search?.trim() ? `%${q.search.trim()}%` : undefined;
    const base = [
      q.chain ? sql`slug = ${q.chain}` : undefined,
      term ? sql`(name ilike ${term} or address ilike ${term} or town ilike ${term})` : undefined,
    ];
    const picked = [...base, q.blocker ? sql`reason = ${q.blocker}` : STORE_HOURS_OPEN];
    const [rows, counts] = await Promise.all([
      this.db.execute<{
        total_count: number;
        id: string;
        slug: string;
        chain_name: string;
        name: string;
        address: string;
        town: string | null;
        lat: string | null;
        lng: string | null;
        google_place_id: string | null;
        business_status: string | null;
        reason: StoreHoursReasonEnum;
        site: unknown;
        google: unknown;
        manual: unknown;
        site_raw: string | null;
        google_raw: string | null;
      }>(sql`with ${STORE_HOURS_CTE}
        select count(*) over ()::int total_count, * from store_hours ${whereAll(picked)}
        order by ${STORE_HOURS_ORDER}, slug, name, id
        limit ${q.limit} offset ${q.offset}`),
      this.db.execute<{ reason: string; n: number }>(sql`with ${STORE_HOURS_CTE}
        select reason, count(*)::int n from store_hours ${whereAll([...base, sql`reason is not null`])} group by 1`),
    ]);
    const list = [...rows];
    const items = list.map((r) => ({
      storeId: r.id,
      chainSlug: r.slug,
      chainName: r.chain_name,
      name: r.name,
      address: r.address,
      town: r.town ?? undefined,
      lat: r.lat === null ? undefined : Number(r.lat),
      lng: r.lng === null ? undefined : Number(r.lng),
      googlePlaceId: r.google_place_id ?? undefined,
      businessStatus: r.business_status ?? undefined,
      reason: r.reason,
      site: toDays(r.site),
      google: toDays(r.google),
      manual: toDays(r.manual),
      siteRaw: r.site_raw ?? undefined,
      googleRaw: r.google_raw ?? undefined,
    }));
    const filterCounts = Object.fromEntries([...counts].map((c) => [c.reason, c.n]));
    return { items, total: await pageTotal(list, q.offset, () => this.storeHours(firstRow(q))), filterCounts };
  }

  /** To review > Tax numbers: the ones read from most cash registers first */
  async taxNumbers(q: TReviewQueueQuery): Promise<IPage<ITaxNumberReviewItem>> {
    const rows = await this.db.execute<{
      total_count: number;
      tax_number: string;
      chain_id: string;
      slug: string;
      chain_name: string;
      headers: string[];
      registers: number;
      matched_items: number;
      by_ai: boolean;
      other_chains: string[];
      last_seen_at: string;
    }>(sql`with open_numbers as (${OPEN_TAX_NUMBERS})
      select count(*) over ()::int total_count, o.*, c.slug, c.name chain_name,
        array(select c2.name from open_numbers o2 join chains c2 on c2.id = o2.chain_id
              where o2.tax_number = o.tax_number and o2.chain_id <> o.chain_id order by 1) other_chains
      from open_numbers o join chains c on c.id = o.chain_id
      order by o.registers desc, o.matched_items desc, o.tax_number, c.slug
      limit ${q.limit} offset ${q.offset}`);
    const list = [...rows];
    const items = list.map((r) => ({
      taxNumber: r.tax_number,
      chainId: r.chain_id,
      chainSlug: r.slug,
      chainName: r.chain_name,
      headers: r.headers,
      registers: r.registers,
      matchedItems: r.matched_items,
      isAiGuess: r.by_ai,
      otherChains: r.other_chains,
      lastSeenAt: new Date(r.last_seen_at).toISOString(),
    }));
    return { items, total: await pageTotal(list, q.offset, () => this.taxNumbers(firstRow(q))) };
  }

  /** approve: receipts find the chain by this number from now on; reject:
   *  the pair never comes back, whatever registers print it */
  async resolveTaxNumber(body: TResolveTaxNumberInput): Promise<{ taxNumber: string }> {
    const { taxNumber, chainId, decision } = body;
    await this.db.transaction(async (tx) => {
      const seen = [
        ...(await tx.execute<{ header: string | null }>(
          sql`select header from tax_number_sightings where tax_number = ${taxNumber} and chain_id = ${chainId} order by created_at`,
        )),
      ];
      if (seen.length === 0) throw new NotFoundException(`tax number ${taxNumber} was not read for this chain`);
      if (decision === 'reject') {
        await tx.execute(sql`update tax_number_sightings set rejected_at = now()
          where tax_number = ${taxNumber} and chain_id = ${chainId}`);
        return;
      }
      const source = `approved in admin: ${seen.length} cash register(s), "${seen.find((r) => r.header)?.header ?? ''}"`.slice(0, 200);
      const added = await tx.execute<{ tax_number: string }>(sql`insert into chain_tax_numbers (tax_number, chain_id, source)
        values (${taxNumber}, ${chainId}, ${source}) on conflict (tax_number) do nothing returning tax_number`);
      if ([...added].length === 0) throw new ConflictException(`tax number ${taxNumber} already belongs to a chain`);
    });
    return { taxNumber };
  }

  /** a person's week for one store: replaces its 'manual' hours (a day left
   *  out stays unknown, no periods = closed); the site prefers them */
  async setStoreHours(storeId: string, body: TSetStoreHoursInput): Promise<{ storeId: string; days: number }> {
    const [store] = await this.db.execute<{ id: string }>(sql`select id from stores where id = ${storeId}`);
    if (!store) throw new NotFoundException(`store ${storeId} not found`);
    await this.db.transaction(async (tx) => {
      await tx.execute(sql`delete from store_opening_hours where store_id = ${storeId} and source = 'manual'`);
      for (const d of body.days) {
        const periods = d.periods.length ? d.periods : [null];
        for (const [i, p] of periods.entries()) {
          await tx.execute(sql`insert into store_opening_hours (store_id, source, weekday, period, opens, closes, raw)
            values (${storeId}, 'manual', ${d.weekday}, ${i}, ${p?.opens ?? null}, ${p?.closes ?? null}, null)`);
        }
      }
    });
    return { storeId, days: body.days.length };
  }

  private async members(goldIds: string[]): Promise<(IListingCheckMember & { gid: string })[]> {
    const rows = await this.db.execute<{
      gid: string;
      sid: string;
      slug: string;
      raw_string: string;
      brand: string | null;
      category_id: string | null;
      size_value: string | null;
      size_unit: string | null;
      package_size: number | null;
      price: number | null;
      check_status: string;
      blockers: string[] | null;
    }>(sql`
      select l.gold_product_id gid, s.id sid, ch.slug, s.raw_string, b.canonical_name brand, s.category_id,
        s.size_value, s.size_unit, s.package_size, s.check_status, s.check_blockers blockers,
        (select percentile_cont(0.5) within group (order by p.price)
         from raw_products rp join prices p on p.raw_product_id = rp.id where rp.silver_product_id = s.id) price
      from silver_products_gold_product l
      join silver_products s on s.id = l.silver_product_id
      join chains ch on ch.id = s.chain_id
      left join brands b on b.id = s.brand_id
      where l.gold_product_id in (${sql.join(
        goldIds.map((id) => sql`${id}::uuid`),
        sql`, `,
      )})
      order by ch.slug, s.raw_string
    `);
    const paths = await this.categoryPaths();
    return [...rows].map((m) => ({
      gid: m.gid,
      silverProductId: m.sid,
      chainSlug: m.slug,
      rawString: m.raw_string,
      brandName: m.brand ?? undefined,
      categoryPath: m.category_id ? paths.get(m.category_id) : undefined,
      sizeValue: m.size_value === null ? undefined : Number(m.size_value),
      sizeUnit: m.size_unit ?? undefined,
      packageSize: m.package_size ?? 1,
      price: m.price === null ? undefined : Math.round(Number(m.price) * 10) / 10,
      checkStatus: m.check_status as ListingCheckStatusEnum,
      blockers: m.blockers ?? [],
    }));
  }

  private stripGid(m: IListingCheckMember & { gid: string }): IListingCheckMember {
    const { gid: _gid, ...rest } = m;
    return rest;
  }

  private async categoryPaths(): Promise<Map<string, string>> {
    const rows = await this.db.execute<{ id: string; path: string }>(sql`
      select c.id, case when p.name is not null then p.name || ' › ' || c.name else c.name end path
      from categories c left join categories p on p.id = c.parent_id
    `);
    return new Map([...rows].map((r) => [r.id, r.path]));
  }
}
