import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import { and, desc, eq, ilike, inArray, isNull, or, sql } from 'drizzle-orm';

import type {
  IBrand,
  IBrandProduct,
  ICategorySuggestion,
  ICategoryTreeNode,
  IProduct,
  IProductWithAliases,
  ISimilarProduct,
} from '@smetka/shared-types';
import { MergeCandidateSourceEnum, MergeCandidateStatusEnum, ProductAliasSourceEnum } from '@smetka/shared-types';
import type { TAttachAliasInput, TUpdateBrandInput } from '@smetka/validation';
import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { searchVariants } from './mk-translit.helpers.js';
import {
  brandAliases,
  brands,
  catalogProducts,
  categories,
  chains,
  mergeCandidateMembers,
  mergeCandidates,
  priceObservations,
  productAliases,
  products,
  silverProducts,
} from '../database/schema.js';

export interface IListBrandsParams {
  search?: string;
  /** filter to only brands flagged via checkRelatedProducts — the admin
   *  Brands page's "come back to this later" queue. */
  checkRelatedProducts?: boolean;
  /** filter to brands missing websiteUrl/logoUrl/imageUrl respectively —
   *  same "find the gap, go fill it" triage the by-product-count ordering
   *  already serves, just as an explicit filter instead of eyeballing the
   *  list. Independent of each other (an admin might want "no logo" while
   *  a website is already set), so each is its own optional flag rather
   *  than one combined "missing anything" toggle. */
  missingWebsite?: boolean;
  missingLogo?: boolean;
  missingImage?: boolean;
  limit?: number;
  offset?: number;
}

export interface IListProductsParams {
  categoryId?: string;
  /** an admin-picked SUBSET of categoryId's subcategories (multiselect) —
   *  when non-empty, filters to exactly these, ignoring categoryId's other
   *  subcategories. When empty/omitted, categoryId (if a main category)
   *  folds in ALL of its subcategories, same as before. */
  subcategoryIds?: string[];
  search?: string;
  /** exact match against products.sizeValue/sizeUnit — always the BASE
   *  unit (g/ml/count) per that column's own convention, e.g. "1kg" is
   *  sizeValue=1000, sizeUnit='g'. The frontend does the kg->g/l->ml
   *  conversion before this ever reaches the API — see
   *  parseSizeFilter() in the catalog page. */
  sizeValue?: number;
  sizeUnit?: string;
  limit?: number;
  offset?: number;
}

// shared by the catalog-admin product listing and merge-review's candidate
// members — both need "product + its per-chain raw aliases + latest
// price," see IProductWithAliases's own docstring.
@Injectable()
export class CatalogAdminService {
  constructor(@Inject('DRIZZLE_DB') private readonly db: TDrizzleDB) {}

  async listCategories(): Promise<ICategoryTreeNode[]> {
    const rows = await this.db
      .select({
        id: categories.id,
        name: categories.name,
        nameEn: categories.nameEn,
        parentId: categories.parentId,
        createdAt: categories.createdAt,
        productCount: sql<number>`count(${products.id})`.mapWith(Number),
      })
      .from(categories)
      .leftJoin(products, eq(products.categoryId, categories.id))
      .groupBy(categories.id)
      .orderBy(categories.name);

    const byId = new Map<string, ICategoryTreeNode>();
    for (const row of rows) {
      byId.set(row.id, {
        id: row.id,
        name: row.name,
        nameEn: row.nameEn ?? undefined,
        parentId: row.parentId ?? undefined,
        createdAt: row.createdAt.toISOString(),
        productCount: row.productCount,
        subcategories: [],
      });
    }

    // two levels in practice (categories.parentId's own docstring) — an
    // orphaned parentId (shouldn't happen, nothing deletes categories
    // today) falls back to root rather than silently disappearing.
    const roots: ICategoryTreeNode[] = [];
    for (const node of byId.values()) {
      const parent = node.parentId ? byId.get(node.parentId) : undefined;
      if (parent) {
        parent.subcategories.push(node);
      } else {
        roots.push(node);
      }
    }
    return roots;
  }

  async listProducts(params: IListProductsParams): Promise<IProductWithAliases[]> {
    const { categoryId, subcategoryIds, search, sizeValue, sizeUnit, limit = 50, offset = 0 } = params;

    const conditions = [];
    if (sizeValue != null) {
      conditions.push(eq(products.sizeValue, String(sizeValue)));
    }
    if (sizeUnit) {
      conditions.push(eq(products.sizeUnit, sizeUnit));
    }
    if (subcategoryIds && subcategoryIds.length > 0) {
      conditions.push(inArray(products.categoryId, subcategoryIds));
    } else if (categoryId) {
      const categoryIds = await this.categoryAndSubcategoryIds(categoryId);
      conditions.push(inArray(products.categoryId, categoryIds));
    }
    if (search) {
      // matches either script — chains write raw catalogue text in Latin or
      // Cyrillic inconsistently (real examples in this data: "PREKRIVKA ZA
      // VOLAN" sitting next to Cyrillic-named products in the same
      // category), so a Latin query also searches its Cyrillic
      // transliteration and vice versa. See mk-translit.helpers.ts.
      const searchConditions = searchVariants(search).flatMap((variant) => {
        const term = `%${variant}%`;
        return [sql`${products.canonicalName} ilike ${term}`, sql`${products.canonicalNameEn} ilike ${term}`];
      });
      conditions.push(or(...searchConditions)!);
    }

    const rows = await this.db
      .select()
      .from(products)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(products.canonicalName)
      .limit(limit)
      .offset(offset);

    const hydrated = await this.hydrateProducts(rows.map((p) => p.id));
    return rows.map((p) => hydrated.get(p.id) ?? { ...toIProduct(p), aliases: [], price: null });
  }

  /** a category's own id plus, if it's a MAIN category (no parentId), its
   *  subcategories' ids too — a subcategory's own id is returned alone,
   *  it has no children (categories are two levels, see ICategory). */
  private async categoryAndSubcategoryIds(categoryId: string): Promise<string[]> {
    const [category] = await this.db.select().from(categories).where(eq(categories.id, categoryId));
    if (!category) {
      throw new NotFoundException('Category not found');
    }
    if (category.parentId) {
      return [categoryId];
    }
    const subs = await this.db
      .select({ id: categories.id })
      .from(categories)
      .where(eq(categories.parentId, categoryId));
    return [categoryId, ...subs.map((s) => s.id)];
  }

  /** "product + its per-chain raw aliases + latest observed price," the
   *  shape both catalog-admin's listings and merge-review's candidate
   *  members use (IProductWithAliases). Not filtered/ordered — callers
   *  join this map back onto whatever product set/order they already have. */
  async hydrateProducts(productIds: string[]): Promise<Map<string, IProductWithAliases>> {
    if (productIds.length === 0) {
      return new Map();
    }

    const productRows = await this.db.select().from(products).where(inArray(products.id, productIds));

    const aliasRows = await this.db
      .select({
        productId: productAliases.productId,
        chainId: productAliases.chainId,
        chainSlug: chains.slug,
        id: productAliases.id,
        rawString: productAliases.rawString,
      })
      .from(productAliases)
      .innerJoin(chains, eq(chains.id, productAliases.chainId))
      .where(inArray(productAliases.productId, productIds));

    // each alias's OWN latest price (not the product's aggregate) — lets
    // an admin compare per-chain prices side by side, same signal this
    // session's manual Кожувчанка corrections needed. Scoped by raw_string
    // first (cheap, uses the existing store/raw_string index) then matched
    // precisely by (chainId, rawString) in JS, since a plain SQL IN can't
    // express a set of column-pairs without a VALUES join.
    const rawStrings = [...new Set(aliasRows.map((r) => r.rawString))];
    const aliasPriceRows =
      rawStrings.length === 0
        ? []
        : await this.db.execute<{ chain_id: string; raw_string: string; price: string }>(sql`
            select distinct on (s.chain_id, po.raw_string) s.chain_id, po.raw_string, po.price
            from price_observations po
            join stores s on s.id = po.store_id
            where po.raw_string in ${rawStrings}
            order by s.chain_id, po.raw_string, po.observed_on desc
          `);
    const priceByChainRaw = new Map<string, string>();
    for (const row of aliasPriceRows) {
      priceByChainRaw.set(`${row.chain_id}:${row.raw_string}`, row.price);
    }

    const aliasesByProduct = new Map<string, IProductWithAliases['aliases']>();
    for (const row of aliasRows) {
      const list = aliasesByProduct.get(row.productId) ?? [];
      list.push({
        id: row.id,
        chainSlug: row.chainSlug,
        rawString: row.rawString,
        price: priceByChainRaw.get(`${row.chainId}:${row.rawString}`) ?? null,
      });
      aliasesByProduct.set(row.productId, list);
    }

    // latest price only (not a full history) — same DISTINCT ON pattern
    // WatchlistService.cheapestStores() uses for the identical
    // "latest observation per product" need.
    const priceRows = await this.db.execute<{ product_id: string; price: string }>(sql`
      select distinct on (product_id) product_id, price
      from price_observations
      where product_id in ${productIds}
      order by product_id, observed_on desc
    `);
    const priceByProduct = new Map<string, string>();
    for (const row of priceRows) {
      priceByProduct.set(row.product_id, row.price);
    }

    const result = new Map<string, IProductWithAliases>();
    for (const row of productRows) {
      result.set(row.id, {
        ...toIProduct(row),
        aliases: aliasesByProduct.get(row.id) ?? [],
        price: priceByProduct.get(row.id) ?? null,
      });
    }
    return result;
  }

  /** "remove item": splits one alias (and its matching price_observations)
   *  off productId into a brand-new standalone product — never a hard
   *  delete, so it's always reversible via a later merge. Inherits size/
   *  unit/brand/category from the origin product (same physical dimensions
   *  is the common case for a flavor/promo-pack split), canonicalName is
   *  just the raw string itself — same "no LLM available here" convention
   *  services/ingest/match.py's create_product() blind-create path uses. */
  async removeAlias(productId: string, aliasId: string): Promise<IProductWithAliases> {
    const [alias] = await this.db
      .select()
      .from(productAliases)
      .where(and(eq(productAliases.id, aliasId), eq(productAliases.productId, productId)));
    if (!alias) {
      throw new NotFoundException('Alias not found on this product');
    }

    const [origin] = await this.db.select().from(products).where(eq(products.id, productId));
    if (!origin) {
      throw new NotFoundException('Product not found');
    }

    const newProductId = await this.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(products)
        .values({
          canonicalName: alias.rawString,
          brand: origin.brand,
          sizeValue: origin.sizeValue,
          sizeUnit: origin.sizeUnit,
          unitType: origin.unitType,
          packageCount: origin.packageCount,
          category: origin.category,
          categoryId: origin.categoryId,
        })
        .returning({ id: products.id });

      await tx.update(productAliases).set({ productId: created.id }).where(eq(productAliases.id, aliasId));
      await tx
        .update(priceObservations)
        .set({ productId: created.id })
        .where(and(eq(priceObservations.productId, productId), eq(priceObservations.rawString, alias.rawString)));

      return created.id;
    });

    const hydrated = await this.hydrateProducts([newProductId]);
    const result = hydrated.get(newProductId);
    if (!result) {
      throw new Error('Failed to hydrate newly split product');
    }
    return result;
  }

  /** "add item": either move an existing alias (wherever it currently
   *  lives) onto productId, or attach a previously-unmatched raw string as
   *  a brand-new alias — mirrors services/ingest/llm_match.py's
   *  write_alias()/reresolve_alias(). Returns productId hydrated. */
  async attachAlias(productId: string, input: TAttachAliasInput): Promise<IProductWithAliases> {
    const [target] = await this.db.select().from(products).where(eq(products.id, productId));
    if (!target) {
      throw new NotFoundException('Product not found');
    }

    if ('aliasId' in input) {
      const [alias] = await this.db.select().from(productAliases).where(eq(productAliases.id, input.aliasId));
      if (!alias) {
        throw new NotFoundException('Alias not found');
      }
      if (alias.productId === productId) {
        throw new BadRequestException('Alias is already attached to this product');
      }

      await this.db.transaction(async (tx) => {
        await tx.update(productAliases).set({ productId }).where(eq(productAliases.id, input.aliasId));
        await tx
          .update(priceObservations)
          .set({ productId })
          .where(and(eq(priceObservations.productId, alias.productId), eq(priceObservations.rawString, alias.rawString)));
      });
    } else {
      const { chainId, rawString } = input;
      const [existing] = await this.db
        .select()
        .from(productAliases)
        .where(and(eq(productAliases.chainId, chainId), eq(productAliases.rawString, rawString)));
      if (existing) {
        throw new BadRequestException('This raw string is already aliased to a product');
      }

      await this.db.transaction(async (tx) => {
        await tx.insert(productAliases).values({
          chainId,
          rawString,
          productId,
          confidence: '1',
          source: ProductAliasSourceEnum.Manual,
        });
        await tx.execute(sql`
          update price_observations po
          set product_id = ${productId}
          from stores s
          where po.store_id = s.id
            and s.chain_id = ${chainId}
            and po.raw_string = ${rawString}
        `);
      });
    }

    const hydrated = await this.hydrateProducts([productId]);
    const result = hydrated.get(productId);
    if (!result) {
      throw new Error('Failed to hydrate product after attach');
    }
    return result;
  }

  /** raw price_observations strings with no product_alias yet, for the
   *  "add item" picker's raw-string path — same idea as
   *  services/ingest/llm_match.py's unaliased_strings(), scoped small for
   *  interactive search rather than a full-corpus batch pull. */
  async searchUnmatched(params: { chainId?: string; search?: string; limit?: number }) {
    const { chainId, search, limit = 30 } = params;

    const conditions = [sql`pa.id is null`];
    if (chainId) {
      conditions.push(sql`s.chain_id = ${chainId}`);
    }
    if (search) {
      // same cross-script matching as listProducts's search — see
      // mk-translit.helpers.ts.
      const variantConditions = searchVariants(search).map((variant) => sql`po.raw_string ilike ${`%${variant}%`}`);
      conditions.push(sql`(${sql.join(variantConditions, sql` or `)})`);
    }

    const rows = await this.db.execute<{ chain_id: string; chain_slug: string; raw_string: string }>(sql`
      select distinct on (s.chain_id, po.raw_string)
        s.chain_id, c.slug as chain_slug, po.raw_string
      from price_observations po
      join stores s on s.id = po.store_id
      join chains c on c.id = s.chain_id
      left join product_aliases pa on pa.chain_id = s.chain_id and pa.raw_string = po.raw_string
      where ${sql.join(conditions, sql` and `)}
      order by s.chain_id, po.raw_string
      limit ${limit}
    `);

    return rows.map((r) => ({ chainId: r.chain_id, chainSlug: r.chain_slug, rawString: r.raw_string }));
  }

  /** the actual merge transaction: reassigns every OTHER selected member's
   *  product_aliases/price_observations onto keeperProductId, then deletes
   *  those members — a direct TypeScript port of
   *  services/ingest/llm_match.py's apply_cross_chain_merge(), including
   *  its existence-recheck-before-reassigning guard (a member could in
   *  theory already be gone, e.g. two overlapping merges). Shared by
   *  merge-review's approve() and this module's ad hoc merge endpoint —
   *  one place that knows how a merge actually happens. */
  async mergeProducts(keeperProductId: string, memberProductIds: string[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      for (const memberId of memberProductIds) {
        if (memberId === keeperProductId) continue;
        const [stillExists] = await tx.select({ id: products.id }).from(products).where(eq(products.id, memberId));
        if (!stillExists) continue;

        await tx.update(productAliases).set({ productId: keeperProductId }).where(eq(productAliases.productId, memberId));
        await tx
          .update(priceObservations)
          .set({ productId: keeperProductId })
          .where(eq(priceObservations.productId, memberId));
        await tx.delete(products).where(eq(products.id, memberId));
      }
    });
  }

  /** ad hoc merge of any admin-picked set of products (not tied to a
   *  pre-queued merge_candidates row). Inserts the audit row(s) BEFORE
   *  calling mergeProducts() — merge_candidate_members.productId has a
   *  real FK to products, so it has to reference the losing members while
   *  they still exist; their own member rows cascade-delete once
   *  mergeProducts() removes the products, leaving just the keeper's —
   *  same "dangling reduced membership" shape merge-review's list()
   *  already tolerates for detector-sourced candidates. */
  async mergeAdHoc(keeperProductId: string, memberProductIds: string[], reviewerId: string) {
    if (!memberProductIds.includes(keeperProductId)) {
      throw new BadRequestException('keeperProductId must be one of memberProductIds');
    }
    const existing = await this.db.select({ id: products.id }).from(products).where(inArray(products.id, memberProductIds));
    if (existing.length !== memberProductIds.length) {
      throw new BadRequestException('One or more memberProductIds do not exist');
    }

    const [candidate] = await this.db
      .insert(mergeCandidates)
      .values({
        source: MergeCandidateSourceEnum.Manual,
        status: MergeCandidateStatusEnum.Approved,
        keeperProductId,
        reviewedBy: reviewerId,
        reviewedAt: new Date(),
      })
      .returning({ id: mergeCandidates.id });

    await this.db.insert(mergeCandidateMembers).values(
      memberProductIds.map((productId) => ({ mergeCandidateId: candidate.id, productId })),
    );

    await this.mergeProducts(keeperProductId, memberProductIds);

    return { id: candidate.id, status: MergeCandidateStatusEnum.Approved, keeperProductId };
  }

  async assignCategory(productId: string, categoryId: string): Promise<IProductWithAliases> {
    const [category] = await this.db.select().from(categories).where(eq(categories.id, categoryId));
    if (!category) {
      throw new NotFoundException('Category not found');
    }
    const result = await this.db
      .update(products)
      .set({ categoryId })
      .where(eq(products.id, productId))
      .returning({ id: products.id });
    if (result.length === 0) {
      throw new NotFoundException('Product not found');
    }

    const hydrated = await this.hydrateProducts([productId]);
    const hydratedResult = hydrated.get(productId);
    if (!hydratedResult) {
      throw new Error('Failed to hydrate product after category assignment');
    }
    return hydratedResult;
  }

  /** "maybe belongs here": for each product already in categoryId, find its
   *  nearest neighbors (by trigram distance on canonicalName) among
   *  products NOT in this category, index-backed via
   *  products_canonical_name_trgm_idx — cost scales with category size,
   *  not full catalog size. Keeps the single best match per candidate
   *  product across all such lookups. Never auto-applied; an admin accepts
   *  (assignCategory) or ignores each suggestion. */
  async categorySuggestions(categoryId: string, limit = 20): Promise<ICategorySuggestion[]> {
    const [category] = await this.db.select().from(categories).where(eq(categories.id, categoryId));
    if (!category) {
      throw new NotFoundException('Category not found');
    }

    const rows = await this.db.execute<{
      candidate_id: string;
      matched_id: string;
      score: number;
    }>(sql`
      select distinct on (candidate.id)
        candidate.id as candidate_id,
        member.id as matched_id,
        similarity(candidate.canonical_name, member.canonical_name) as score
      from products member
      cross join lateral (
        select p.id, p.canonical_name
        from products p
        where p.category_id is distinct from ${categoryId}
        order by p.canonical_name <-> member.canonical_name
        limit 5
      ) candidate
      where member.category_id = ${categoryId}
        and similarity(candidate.canonical_name, member.canonical_name) > 0.3
      order by candidate.id, score desc
    `);

    const topRows = rows
      .slice()
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);

    const candidateIds = topRows.map((r) => r.candidate_id);
    const matchedIds = topRows.map((r) => r.matched_id);
    const hydrated = await this.hydrateProducts(candidateIds);
    const matchedRows =
      matchedIds.length === 0 ? [] : await this.db.select().from(products).where(inArray(products.id, matchedIds));
    const matchedById = new Map(matchedRows.map((p) => [p.id, toIProduct(p)]));

    return topRows
      .map((row) => {
        const product = hydrated.get(row.candidate_id);
        const matchedProduct = matchedById.get(row.matched_id);
        if (!product || !matchedProduct) return undefined;
        return { product, matchedProduct, score: row.score };
      })
      .filter((s): s is ICategorySuggestion => s !== undefined);
  }

  /** "products that look like duplicates of this one" — REGARDLESS of
   *  category, unlike categorySuggestions above. The point is surfacing a
   *  cross-category duplicate an admin browsing by category would never
   *  put side by side (a real, recurring case this session hit by hand —
   *  e.g. the "5+1"/"3+1"/"6/1" pack-notation duplicates that landed as
   *  separate products with no reason to ever appear in the same category
   *  filter). Single index-backed KNN lookup (one nearest-neighbor search
   *  against products_canonical_name_trgm_idx), not a per-category-member
   *  LATERAL join like categorySuggestions — cheap enough to call lazily
   *  per product card rather than needing to be pre-aggregated. */
  async similarProducts(productId: string, limit = 10): Promise<ISimilarProduct[]> {
    const [target] = await this.db.select().from(products).where(eq(products.id, productId));
    if (!target) {
      throw new NotFoundException('Product not found');
    }

    const rows = await this.db.execute<{ id: string; score: number }>(sql`
      select p.id, similarity(p.canonical_name, ${target.canonicalName}) as score
      from products p
      where p.id != ${productId}
      order by p.canonical_name <-> ${target.canonicalName}
      limit ${limit}
    `);

    const candidates = rows.filter((r) => r.score > 0.3);
    const hydrated = await this.hydrateProducts(candidates.map((r) => r.id));
    return candidates
      .map((row) => {
        const product = hydrated.get(row.id);
        if (!product) return undefined;
        return { product, score: row.score };
      })
      .filter((s): s is ISimilarProduct => s !== undefined);
  }

  /** shared filter-condition builder for listBrands/countBrands — kept in
   *  one place so the count always reflects exactly the same filter set
   *  the list itself uses, rather than two conditions lists drifting
   *  apart over time. */
  private buildBrandsConditions(
    params: Pick<IListBrandsParams, 'search' | 'checkRelatedProducts' | 'missingWebsite' | 'missingLogo' | 'missingImage'>,
  ) {
    const { search, checkRelatedProducts, missingWebsite, missingLogo, missingImage } = params;
    const conditions = [];
    if (search) conditions.push(ilike(brands.canonicalName, `%${search}%`));
    if (checkRelatedProducts) conditions.push(eq(brands.checkRelatedProducts, true));
    if (missingWebsite) conditions.push(isNull(brands.websiteUrl));
    if (missingLogo) conditions.push(isNull(brands.logoUrl));
    if (missingImage) conditions.push(isNull(brands.imageUrl));
    return conditions;
  }

  /** total brand count matching the SAME filters listBrands() applies —
   *  a separate query rather than piggybacking on listBrands' own result
   *  (that's page-limited by design) so the Brands page can show "N total"
   *  without fetching every row. */
  async countBrands(
    params: Pick<IListBrandsParams, 'search' | 'checkRelatedProducts' | 'missingWebsite' | 'missingLogo' | 'missingImage'>,
  ): Promise<number> {
    const conditions = this.buildBrandsConditions(params);
    const [row] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(brands)
      .where(conditions.length ? and(...conditions) : undefined);
    return row?.count ?? 0;
  }

  /** admin Brands page — paginated, product-count-sorted so the
   *  highest-impact brands (the ones actually worth manually curating)
   *  surface first, matching the "prioritize by volume, don't try to
   *  manually verify all ~3,000" triage the user settled on. */
  async listBrands(params: IListBrandsParams): Promise<IBrand[]> {
    const { limit = 50, offset = 0 } = params;
    const conditions = this.buildBrandsConditions(params);

    // scalar subqueries per table, not a leftJoin+groupBy across BOTH
    // product tables — joining brands to two one-to-many tables at once
    // would fan out (a brand with 3 catalog rows and 5 silver rows
    // produces 15 joined rows before any aggregation), silently inflating
    // both counts. Two independent correlated subqueries avoid that.
    //
    // sql.raw('brands.id') is deliberate, not a shortcut — real bug found
    // live 2026-09-05: brands AND catalog_products both have an `id`
    // column, and Drizzle's sql`` template interpolates a column
    // reference as its bare name ("id"), not table-qualified. Inside a
    // subquery whose own FROM is catalog_products, that bare "id" was
    // resolving to catalog_products.id (the innermost matching column),
    // not the outer brands.id — silently turning the correlation into
    // "brand_id = id" on the SAME table, which is never true, so every
    // count came back 0. sql.raw with an explicit table prefix bypasses
    // Drizzle's un-qualified interpolation and fixes the correlation.
    const catalogCountSql = sql<number>`(select count(*) from ${catalogProducts} where ${catalogProducts.brandId} = ${sql.raw('brands.id')})::int`;
    const silverCountSql = sql<number>`(select count(*) from ${silverProducts} where ${silverProducts.brandId} = ${sql.raw('brands.id')})::int`;

    const rows = await this.db
      .select({
        id: brands.id,
        canonicalName: brands.canonicalName,
        canonicalNameEn: brands.canonicalNameEn,
        logoUrl: brands.logoUrl,
        imageUrl: brands.imageUrl,
        websiteUrl: brands.websiteUrl,
        description: brands.description,
        checkRelatedProducts: brands.checkRelatedProducts,
        catalogCount: catalogCountSql,
        silverCount: silverCountSql,
      })
      .from(brands)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(sql`${catalogCountSql} + ${silverCountSql}`), brands.canonicalName)
      .limit(limit)
      .offset(offset);

    return rows.map((row) => this.toIBrand(row, row.catalogCount + row.silverCount));
  }

  /** every product linked to a brand, across BOTH product tables — see
   *  IBrandProduct's own docstring for why a lightweight combined shape
   *  instead of the full IProduct hydration. Ordered source-then-name so
   *  an admin scanning for a wrong merge sees each table's rows grouped
   *  together rather than interleaved. */
  async getBrandProducts(brandId: string): Promise<IBrandProduct[]> {
    const [brand] = await this.db.select({ id: brands.id }).from(brands).where(eq(brands.id, brandId));
    if (!brand) {
      throw new NotFoundException('Brand not found');
    }

    const catalogRows = await this.db
      .select({
        id: catalogProducts.id,
        canonicalName: catalogProducts.canonicalName,
        categoryName: categories.name,
      })
      .from(catalogProducts)
      .leftJoin(categories, eq(categories.id, catalogProducts.categoryId))
      .where(eq(catalogProducts.brandId, brandId))
      .orderBy(catalogProducts.canonicalName);

    const silverRows = await this.db
      .select({
        id: silverProducts.id,
        canonicalName: silverProducts.canonicalName,
        rawString: silverProducts.rawString,
        chainSlug: chains.slug,
        categoryName: categories.name,
      })
      .from(silverProducts)
      .innerJoin(chains, eq(chains.id, silverProducts.chainId))
      .leftJoin(categories, eq(categories.id, silverProducts.categoryId))
      .where(eq(silverProducts.brandId, brandId))
      .orderBy(silverProducts.canonicalName);

    return [
      ...catalogRows.map(
        (row): IBrandProduct => ({
          id: row.id,
          source: 'catalog',
          canonicalName: row.canonicalName,
          categoryName: row.categoryName ?? undefined,
        }),
      ),
      ...silverRows.map(
        (row): IBrandProduct => ({
          id: row.id,
          source: 'silver',
          canonicalName: row.canonicalName,
          rawString: row.rawString,
          chainSlug: row.chainSlug,
          categoryName: row.categoryName ?? undefined,
        }),
      ),
    ];
  }

  /** ad hoc merge of any admin-picked set of brands — same "reassign every
   *  OTHER member's references onto the keeper, then delete those members"
   *  shape mergeProducts() already uses, extended to brand_aliases too
   *  (unlike products, a brand has a second referencing table whose own
   *  raw_text column is globally unique, so a member's alias that the
   *  keeper already holds under a different spelling gets dropped instead
   *  of reassigned — same conflict this session's dedupe_brands.py script
   *  hit and fixed live 2026-09-05). */
  async mergeBrands(keeperBrandId: string, memberBrandIds: string[]): Promise<IBrand> {
    if (!memberBrandIds.includes(keeperBrandId)) {
      throw new BadRequestException('keeperBrandId must be one of memberBrandIds');
    }
    const existing = await this.db.select({ id: brands.id }).from(brands).where(inArray(brands.id, memberBrandIds));
    if (existing.length !== memberBrandIds.length) {
      throw new BadRequestException('One or more memberBrandIds do not exist');
    }

    await this.db.transaction(async (tx) => {
      for (const memberId of memberBrandIds) {
        if (memberId === keeperBrandId) continue;
        const [stillExists] = await tx.select({ id: brands.id }).from(brands).where(eq(brands.id, memberId));
        if (!stillExists) continue;

        await tx.update(catalogProducts).set({ brandId: keeperBrandId }).where(eq(catalogProducts.brandId, memberId));
        await tx.update(silverProducts).set({ brandId: keeperBrandId }).where(eq(silverProducts.brandId, memberId));
        await tx.execute(sql`
          update ${brandAliases} set brand_id = ${keeperBrandId}
          where brand_id = ${memberId}
            and raw_text not in (select raw_text from ${brandAliases} where brand_id = ${keeperBrandId})
        `);
        await tx.delete(brandAliases).where(eq(brandAliases.brandId, memberId));
        await tx.delete(brands).where(eq(brands.id, memberId));
      }
    });

    const [keeper] = await this.db.select().from(brands).where(eq(brands.id, keeperBrandId));
    if (!keeper) {
      throw new NotFoundException('Brand not found');
    }
    return this.toIBrand(keeper, await this.countBrandProducts(keeperBrandId));
  }

  async updateBrand(brandId: string, body: TUpdateBrandInput): Promise<IBrand> {
    const patch: Partial<typeof brands.$inferInsert> = {};
    if (body.websiteUrl !== undefined) patch.websiteUrl = body.websiteUrl;
    if (body.checkRelatedProducts !== undefined) patch.checkRelatedProducts = body.checkRelatedProducts;
    if (body.description !== undefined) patch.description = body.description;
    const [updated] = await this.db.update(brands).set(patch).where(eq(brands.id, brandId)).returning();
    if (!updated) {
      throw new NotFoundException('Brand not found');
    }
    return this.toIBrand(updated, await this.countBrandProducts(brandId));
  }

  /** shared by both upload endpoints (logo vs image) — same "which
   *  column" branch, everything else identical. */
  async updateBrandAsset(brandId: string, field: 'logoUrl' | 'imageUrl', url: string): Promise<IBrand> {
    const [updated] = await this.db
      .update(brands)
      .set({ [field]: url })
      .where(eq(brands.id, brandId))
      .returning();
    if (!updated) {
      throw new NotFoundException('Brand not found');
    }
    return this.toIBrand(updated, await this.countBrandProducts(brandId));
  }

  private async countBrandProducts(brandId: string): Promise<number> {
    const [{ catalogCount }] = await this.db
      .select({ catalogCount: sql<number>`count(*)::int` })
      .from(catalogProducts)
      .where(eq(catalogProducts.brandId, brandId));
    const [{ silverCount }] = await this.db
      .select({ silverCount: sql<number>`count(*)::int` })
      .from(silverProducts)
      .where(eq(silverProducts.brandId, brandId));
    return catalogCount + silverCount;
  }

  private toIBrand(
    row: {
      id: string;
      canonicalName: string;
      canonicalNameEn: string | null;
      logoUrl: string | null;
      imageUrl: string | null;
      websiteUrl: string | null;
      description: string | null;
      checkRelatedProducts: boolean;
    },
    productCount: number,
  ): IBrand {
    return {
      id: row.id,
      canonicalName: row.canonicalName,
      canonicalNameEn: row.canonicalNameEn ?? undefined,
      logoUrl: row.logoUrl ?? undefined,
      imageUrl: row.imageUrl ?? undefined,
      websiteUrl: row.websiteUrl ?? undefined,
      description: row.description ?? undefined,
      checkRelatedProducts: row.checkRelatedProducts,
      productCount,
    };
  }
}

// written by services/ingest/llm_match.py's backfill-brand when the LLM
// correctly determines a product has no real brand -- distinct from NULL
// ("never checked") so that pipeline doesn't re-ask about the same
// product forever, but purely an ingest-internal detail: never surfaced
// past this mapping, so the admin UI shows the same "no brand" state
// (falsy) it always has, not the literal sentinel string.
const BRAND_MISSING_SENTINEL = 'brand_missing';

function toIProduct(row: typeof products.$inferSelect): IProduct {
  return {
    id: row.id,
    brand: row.brand && row.brand !== BRAND_MISSING_SENTINEL ? row.brand : undefined,
    canonicalName: row.canonicalName,
    canonicalNameEn: row.canonicalNameEn ?? undefined,
    sizeValue: row.sizeValue != null ? Number(row.sizeValue) : undefined,
    sizeUnit: row.sizeUnit ?? undefined,
    unitType: row.unitType ?? undefined,
    packageCount: row.packageCount ?? undefined,
    alcoholPct: row.alcoholPct != null ? Number(row.alcoholPct) : undefined,
    category: row.category ?? undefined,
    categoryId: row.categoryId ?? undefined,
    imageUrl: row.imageUrl ?? undefined,
    barcode: row.barcode ?? undefined,
  };
}
