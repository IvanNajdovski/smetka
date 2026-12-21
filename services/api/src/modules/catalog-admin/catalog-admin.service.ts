import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import { and, asc, desc, eq, inArray, isNotNull, isNull, sql, type SQL } from 'drizzle-orm';

import type {
  CompanyKindEnum,
  IBrand,
  IBrandDistributor,
  IBrandImageSuggestionGroup,
  IBrandProduct,
  ICategoryTreeNode,
  IGoldCategorySuggestion,
  IGoldImageCheck,
  IGoldImageCheckProduct,
  IGoldImageSuggestionGroup,
  TGoldImageCheckReason,
  IGoldProduct,
  IGoldProductImage,
  IGoldProductPage,
  IGoldProductWithMembers,
  IManufacturer,
  ISimilarGoldProduct,
  IUnresolvedProduct,
} from '@smetka/shared-types';
import {
  BRAND_FILTER_SQL,
  MANUFACTURER_FILTER_SQL,
  MISSING_IMAGE_DEPARTMENTS,
  BROKEN_IMAGE_URL,
  brandSearch,
  manufacturerSearch,
  type TMissingImageDepartment,
} from './catalog-admin.constants.js';
import { BrandAdminFilterEnum, ManufacturerAdminFilterEnum } from '@smetka/shared-types';
import type { IAdminPage, IPage } from '@smetka/shared-types';
import type { TAdminListQuery } from '@smetka/validation';
import { mergeGold, recomputeGoldAttributes, splitListing } from '../../common/gold-links/gold-links.helpers.js';
import { pageTotal } from '../../common/utils/page.utils.js';
import { filterCountColumns, nameSearch, parseFilterKeys, splitCounts, whereAll } from '../../common/search/admin-search.helpers.js';
import { BrandMatchStatusEnum, ProductAliasSourceEnum, GoldStatusEnum, SaleTypeEnum, SetKindEnum } from '@smetka/shared-types';
import type {
  TAddBrandDistributorInput,
  TAttachAliasInput,
  TCreateBrandInput,
  TCreateManufacturerInput,
  TResolveBrandInput,
  TSetSaleTypeInput,
  TUpdateBrandInput,
  TUpdateManufacturerInput,
} from '@smetka/validation';
import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { isUniqueViolation } from '../../common/utils/postgres-error.utils.js';
import {
  brandAliases,
  brandAliasesStaging,
  brandDistributors,
  brandImageSuggestions,
  brands,
  categories,
  chains,
  goldImageSuggestions,
  goldProductImages,
  goldProducts,
  manufacturers,
  silverProducts,
  silverProductsGoldProduct,
  silverProductsStaging,
  siteReports,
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
  /** brands with a logo source waiting for an upload (logoSourceUrl);
   *  uploading a logo clears it */
  logoPending?: boolean;
  limit?: number;
  offset?: number;
}

export interface IListProductsParams {
  categoryId?: string;
  /** distinct chains among the product's listings, inclusive bounds:
   *  minChains=10 alone is "10+", min=max=9 is exactly 9 */
  minChains?: number;
  maxChains?: number;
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
// members — both need "gold product + its per-chain raw aliases + latest
// price," see IGoldProductWithMembers's own docstring.
/** a json_build_object image row as the API type (nulls become absent) */

const toImage = (
  i: IGoldProductImage & { sourceUrl?: string | null; replaceReason?: string | null; shows?: string | null },
): IGoldProductImage => ({
  id: i.id,
  url: i.url,
  position: i.position,
  source: i.source,
  sourceUrl: i.sourceUrl ?? undefined,
  replaceReason: i.replaceReason ?? undefined,
  shows: i.shows ?? undefined,
  sizeDiffers: i.sizeDiffers || undefined,
});

@Injectable()
export class CatalogAdminService {
  constructor(@Inject('DRIZZLE_DB') private readonly db: TDrizzleDB) {}

  async listCategories(): Promise<ICategoryTreeNode[]> {
    // counts gold_products, not the old products table — this backs the
    // Catalog admin page's category browser, and that page moved to the
    // GOLD layer (see listGoldProducts/hydrateGoldProducts below). Nothing
    // else calls this method (confirmed via grep 2026-09-16) — merge-review
    // and category-review have their own category-path lookups.
    const rows = await this.db
      .select({
        id: categories.id,
        name: categories.name,
        nameEn: categories.nameEn,
        parentId: categories.parentId,
        createdAt: categories.createdAt,
        productCount: sql<number>`count(${goldProducts.id})`.mapWith(Number),
      })
      .from(categories)
      .leftJoin(goldProducts, eq(goldProducts.categoryId, categories.id))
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

  // ------------------------------------------------------------------
  // GOLD layer — the Catalog admin page's data source, and (2026-09-19)
  // the ONLY layer this service knows about. The old products/
  // productAliases-backed methods that used to sit above this comment
  // (listProducts, hydrateProducts, removeAlias, attachAlias,
  // searchUnmatched, mergeProducts, mergeAdHoc, assignCategory,
  // categorySuggestions, similarProducts) are retired along with the
  // products/productAliases tables themselves — see
  // services/ingest/CLAUDE.md's "products/productAliases retired" note.
  // merge-review now calls hydrateGoldProducts()/mergeGoldProducts()
  // below directly, the same same-process-service-call relationship it
  // used to have with the old methods. See build_gold_products.py's own
  // module docstring for the matching pipeline that populates
  // gold_products/silver_products_gold_product in the first place; these
  // methods are the human override layer on top of that automation.
  //
  // mergeGoldProducts() itself stays a direct, un-audited merge — same as
  // before, and still correct for the ad hoc "admin picks any set of
  // products and merges them" path (POST .../products/merge), which never
  // had a pre-existing candidate row to update. The review-queue path
  // (MergeReviewService.approve()) is different: it operates on a
  // goldMergeCandidates row a detector already queued, and updates THAT
  // row's status/keeper/reviewedBy in place — no separate audit write
  // needed here, unlike the old mergeAdHoc()'s job of creating a brand-new
  // audit row for a merge that had no candidate behind it.

  async listGoldProducts(params: IListProductsParams): Promise<IGoldProductPage> {
    const { categoryId, subcategoryIds, search, sizeValue, sizeUnit, minChains, maxChains, limit = 30, offset = 0 } =
      params;

    // distinct chains among a gold product's listings
    const chainCount = sql<number>`(
      select count(distinct sp.chain_id)::int
      from ${silverProductsGoldProduct} m
      join ${silverProducts} sp on sp.id = m.silver_product_id
      where m.gold_product_id = ${goldProducts.id}
    )`;

    const conditions = [];
    if (minChains != null) {
      conditions.push(sql`${chainCount} >= ${minChains}`);
    }
    if (maxChains != null) {
      conditions.push(sql`${chainCount} <= ${maxChains}`);
    }
    if (sizeValue != null) {
      conditions.push(eq(goldProducts.sizeValue, String(sizeValue)));
    }
    if (sizeUnit) {
      conditions.push(eq(goldProducts.sizeUnit, sizeUnit));
    }
    if (subcategoryIds && subcategoryIds.length > 0) {
      conditions.push(inArray(goldProducts.categoryId, subcategoryIds));
    } else if (categoryId) {
      const categoryIds = await this.categoryAndSubcategoryIds(categoryId);
      conditions.push(inArray(goldProducts.categoryId, categoryIds));
    }
    // every word, in any order, in either script (mk-translit.helpers.ts)
    const match = nameSearch(search, [(p) => sql`${goldProducts.canonicalName} ilike ${p}`, (p) => sql`${goldProducts.canonicalNameEn} ilike ${p}`]);
    if (match) conditions.push(match);

    const where = conditions.length > 0 ? and(...conditions) : undefined;
    const filteringChains = minChains != null || maxChains != null;
    const [rows, [{ total }]] = await Promise.all([
      this.db
        .select({ id: goldProducts.id })
        .from(goldProducts)
        .where(where)
        // with a chain filter, most chains first (a "10+" page starts at the top)
        .orderBy(...(filteringChains ? [desc(chainCount), goldProducts.canonicalName] : [goldProducts.canonicalName]))
        .limit(limit)
        .offset(offset),
      this.db.select({ total: sql<number>`count(*)::int` }).from(goldProducts).where(where),
    ]);

    const hydrated = await this.hydrateGoldProducts(rows.map((p) => p.id));
    return {
      items: rows.map((p) => hydrated.get(p.id)).filter((p): p is IGoldProductWithMembers => p !== undefined),
      total,
    };
  }

  /** "gold product + its member silver_products rows + latest observed
   *  price" — the GOLD-layer equivalent of hydrateProducts(). Not
   *  filtered/ordered — callers join this map back onto whatever gold
   *  product set/order they already have. */
  async hydrateGoldProducts(goldProductIds: string[]): Promise<Map<string, IGoldProductWithMembers>> {
    if (goldProductIds.length === 0) {
      return new Map();
    }

    const goldRows = await this.db.select().from(goldProducts).where(inArray(goldProducts.id, goldProductIds));
    const brandById = new Map<string, string>();
    const brandIds = [...new Set(goldRows.map((r) => r.brandId).filter((id): id is string => id !== null))];
    if (brandIds.length > 0) {
      const brandRows = await this.db.select({ id: brands.id, canonicalName: brands.canonicalName }).from(brands).where(inArray(brands.id, brandIds));
      for (const b of brandRows) brandById.set(b.id, b.canonicalName);
    }

    const memberRows = await this.db
      .select({
        goldProductId: silverProductsGoldProduct.goldProductId,
        id: silverProductsGoldProduct.id,
        silverProductId: silverProductsGoldProduct.silverProductId,
        confidence: silverProductsGoldProduct.confidence,
        source: silverProductsGoldProduct.source,
        rawString: silverProducts.rawString,
        chainSlug: chains.slug,
      })
      .from(silverProductsGoldProduct)
      .innerJoin(silverProducts, eq(silverProducts.id, silverProductsGoldProduct.silverProductId))
      .innerJoin(chains, eq(chains.id, silverProducts.chainId))
      .where(inArray(silverProductsGoldProduct.goldProductId, goldProductIds));

    // each member's OWN latest price, scoped by its silverProductId — same
    // "per-alias price, not the product's aggregate" reasoning
    // hydrateProducts() already documents.
    const silverProductIds = memberRows.map((r) => r.silverProductId);
    const memberPriceRows =
      silverProductIds.length === 0
        ? []
        : await this.db.execute<{ silver_product_id: string; price: string }>(sql`
            select distinct on (r.silver_product_id) r.silver_product_id, pp.price
            from raw_products r
            join prices pp on pp.raw_product_id = r.id
            join price_stores ps on ps.price_id = pp.id
            where r.silver_product_id in ${silverProductIds}
            order by r.silver_product_id, ps.last_seen desc
          `);
    const priceBySilverProduct = new Map<string, string>();
    for (const row of memberPriceRows) {
      priceBySilverProduct.set(row.silver_product_id, row.price);
    }

    const membersByGoldProduct = new Map<string, IGoldProductWithMembers['members']>();
    for (const row of memberRows) {
      const list = membersByGoldProduct.get(row.goldProductId) ?? [];
      list.push({
        id: row.id,
        silverProductId: row.silverProductId,
        rawString: row.rawString,
        chainSlug: row.chainSlug,
        price: priceBySilverProduct.get(row.silverProductId) ?? null,
        confidence: Number(row.confidence),
        source: row.source,
      });
      membersByGoldProduct.set(row.goldProductId, list);
    }

    // gold product's own latest price — the same DISTINCT ON pattern,
    // scoped by every member silver_product_id at once rather than one
    // product_id column (gold_products has no direct pointer from the
    // price tables, deliberately — prices reach gold only through
    // raw_products.silver_product_id and the relation table).
    const priceRows =
      silverProductIds.length === 0
        ? []
        : await this.db.execute<{ silver_product_id: string; gold_product_id: string; price: string }>(sql`
            select distinct on (m.gold_product_id) m.gold_product_id, r.silver_product_id, pp.price
            from raw_products r
            join prices pp on pp.raw_product_id = r.id
            join price_stores ps on ps.price_id = pp.id
            join ${silverProductsGoldProduct} m on m.silver_product_id = r.silver_product_id
            where m.gold_product_id in ${goldProductIds}
            order by m.gold_product_id, ps.last_seen desc
          `);
    const priceByGoldProduct = new Map<string, string>();
    for (const row of priceRows) {
      priceByGoldProduct.set(row.gold_product_id, row.price);
    }

    const imagesByGoldProduct = new Map<string, IGoldProductImage[]>();
    const imageRows = await this.db
      .select()
      .from(goldProductImages)
      .where(inArray(goldProductImages.goldProductId, goldProductIds))
      .orderBy(asc(goldProductImages.position), asc(goldProductImages.createdAt));
    for (const img of imageRows) {
      const list = imagesByGoldProduct.get(img.goldProductId) ?? [];
      list.push({
        id: img.id,
        url: img.url,
        position: img.position,
        source: img.source,
        sourceUrl: img.sourceUrl ?? undefined,
        replaceReason: img.replaceReason ?? undefined,
        shows: img.shows ?? undefined,
        sizeDiffers: img.sizeDiffers || undefined,
      });
      imagesByGoldProduct.set(img.goldProductId, list);
    }

    const result = new Map<string, IGoldProductWithMembers>();
    for (const row of goldRows) {
      const members = membersByGoldProduct.get(row.id) ?? [];
      result.set(row.id, {
        ...this.toIGoldProduct(row, brandById.get(row.brandId ?? ''), members.length),
        images: imagesByGoldProduct.get(row.id) ?? [],
        members,
        price: priceByGoldProduct.get(row.id) ?? null,
      });
    }
    return result;
  }

  private toIGoldProduct(row: typeof goldProducts.$inferSelect, brandName: string | undefined, memberCount: number): IGoldProduct {
    return {
      id: row.id,
      brand: brandName,
      brandId: row.brandId ?? undefined,
      canonicalName: row.canonicalName,
      canonicalNameEn: row.canonicalNameEn ?? undefined,
      categoryId: row.categoryId ?? undefined,
      variant: row.variant ?? undefined,
      sizeValue: row.sizeValue != null ? Number(row.sizeValue) : undefined,
      bonusValue: row.bonusValue != null ? Number(row.bonusValue) : undefined,
      setKind: (row.setKind as SetKindEnum | null) ?? undefined,
      status: row.status as GoldStatusEnum,
      releaseBlockers: row.releaseBlockers ?? undefined,
      sizeUnit: row.sizeUnit ?? undefined,
      unitType: row.unitType ?? undefined,
      packageSize: row.packageSize,
      saleType: row.saleType,
      barcode: row.barcode ?? undefined,
      imageUrl: row.imageUrl ?? undefined,
      memberCount,
    };
  }

  /** one hydrated gold product, or 404 — what every image endpoint returns. */
  private async getGoldProduct(goldProductId: string): Promise<IGoldProductWithMembers> {
    const product = (await this.hydrateGoldProducts([goldProductId])).get(goldProductId);
    if (!product) {
      throw new NotFoundException('Gold product not found');
    }
    return product;
  }

  /** Appends an image (or, with `primary`, puts it first); an URL the
   *  product already has is only moved. gold_products.image_url always
   *  follows the first image, as services/ingest/gold_images.py keeps it. */
  async addGoldImage(
    goldProductId: string,
    image: {
      url: string;
      source: string;
      sourceUrl?: string;
      primary?: boolean;
      foundForSilverProductId?: string | null;
      /** what the photo shows; `showsReviewed` when a person wrote it */
      shows?: string | null;
      showsReviewed?: boolean;
    },
    actorId: string,
  ): Promise<IGoldProductWithMembers> {
    await this.getGoldProduct(goldProductId);
    await this.db.transaction(async (tx) => {
      // The web uploads several files at once: without this lock parallel
      // transactions read the same max(position) and the images share one.
      await tx.execute(sql`select 1 from gold_products where id = ${goldProductId} for update`);
      await tx
        .insert(goldProductImages)
        .values({
          goldProductId,
          url: image.url,
          source: image.source,
          sourceUrl: image.sourceUrl ?? null,
          foundForSilverProductId: image.foundForSilverProductId ?? null,
          shows: image.shows?.trim().slice(0, 300) || null,
          showsReviewed: Boolean(image.shows?.trim() && image.showsReviewed),
          createdBy: actorId,
          position: sql`coalesce((select max(${goldProductImages.position}) + 1 from ${goldProductImages}
                          where ${goldProductImages.goldProductId} = ${goldProductId}), 0)`,
        })
        .onConflictDoNothing({ target: [goldProductImages.goldProductId, goldProductImages.url] });
      if (image.primary) {
        await tx.execute(sql`
          with ordered as (
            select id, row_number() over (order by (url = ${image.url}) desc, position, created_at) - 1 pos
            from gold_product_images where gold_product_id = ${goldProductId})
          update gold_product_images i set position = o.pos from ordered o where o.id = i.id`);
      }
      await this.syncPrimaryImage(tx, goldProductId);
    });
    return this.getGoldProduct(goldProductId);
  }

  /** `imageIds` must be exactly the product's images, in the new order. */
  async orderGoldImages(goldProductId: string, imageIds: string[]): Promise<IGoldProductWithMembers> {
    const current = await this.db
      .select({ id: goldProductImages.id })
      .from(goldProductImages)
      .where(eq(goldProductImages.goldProductId, goldProductId));
    const have = new Set(current.map((r) => r.id));
    if (imageIds.length !== have.size || new Set(imageIds).size !== have.size || !imageIds.every((id) => have.has(id))) {
      throw new BadRequestException("imageIds must list each of the product's images once");
    }
    await this.db.transaction(async (tx) => {
      for (const [position, id] of imageIds.entries()) {
        await tx.update(goldProductImages).set({ position }).where(eq(goldProductImages.id, id));
      }
      await this.syncPrimaryImage(tx, goldProductId);
    });
    return this.getGoldProduct(goldProductId);
  }

  /** Removes one image; returns the product and the removed URL (the
   *  controller deletes an uploaded file once nothing points at it). */
  async deleteGoldImage(goldProductId: string, imageId: string): Promise<{ product: IGoldProductWithMembers; url: string }> {
    const url = await this.db.transaction(async (tx) => {
      const [removed] = await tx
        .delete(goldProductImages)
        .where(and(eq(goldProductImages.id, imageId), eq(goldProductImages.goldProductId, goldProductId)))
        .returning({ url: goldProductImages.url });
      if (!removed) {
        throw new NotFoundException('Image not found');
      }
      await tx.execute(sql`
        with ordered as (
          select id, row_number() over (order by position, created_at) - 1 pos
          from gold_product_images where gold_product_id = ${goldProductId})
        update gold_product_images i set position = o.pos from ordered o where o.id = i.id`);
      await this.syncPrimaryImage(tx, goldProductId);
      return removed.url;
    });
    return { product: await this.getGoldProduct(goldProductId), url };
  }

  /** To review > Photo checks: photos that may belong to a listing that
   *  left their product (gold_image_checks, queued by a trigger on every
   *  split, unlink and move), newest first, with both products' images. */
  async listImageChecks(limit = 20, offset = 0): Promise<IPage<IGoldImageCheck>> {
    const rows = await this.db.execute<{
      total_count: number;
      id: string;
      reason: TGoldImageCheckReason;
      created_at: string | Date;
      image_id: string;
      gold_product_id: string;
      silver_product_id: string | null;
      raw_string: string | null;
      chain_name: string | null;
      listing_brand: string | null;
      listing_gold_id: string | null;
    }>(sql`
      select count(*) over ()::int total_count, k.id, k.reason, k.created_at, k.gold_image_id image_id,
             k.gold_product_id, k.silver_product_id, s.raw_string, ch.name chain_name, sb.canonical_name listing_brand,
             (select l.gold_product_id from silver_products_gold_product l
               where l.silver_product_id = k.silver_product_id) listing_gold_id
      from gold_image_checks k
      join gold_product_images i on i.id = k.gold_image_id
      left join silver_products s on s.id = k.silver_product_id
      left join chains ch on ch.id = s.chain_id
      left join brands sb on sb.id = s.brand_id
      where k.status = 'pending'
      order by k.created_at desc, k.id
      limit ${limit} offset ${offset}`);
    const ids = [...new Set(rows.flatMap((r) => [r.gold_product_id, r.listing_gold_id]).filter((x): x is string => !!x))];
    const products = await this.imageCheckProducts(ids);
    const items: IGoldImageCheck[] = [];
    for (const r of rows) {
      const product = products.get(r.gold_product_id);
      const image = product?.images.find((i) => i.id === r.image_id);
      if (!product || !image) continue;
      const listingProduct = r.listing_gold_id && r.listing_gold_id !== r.gold_product_id ? products.get(r.listing_gold_id) : undefined;
      items.push({
        id: r.id,
        reason: r.reason,
        createdAt: new Date(r.created_at).toISOString(),
        image,
        product,
        listing: {
          silverProductId: r.silver_product_id ?? '',
          chain: r.chain_name ?? '',
          rawString: r.raw_string ?? '(listing deleted)',
          brandName: r.listing_brand,
        },
        listingProduct: listingProduct ?? null,
      });
    }
    return { items, total: await pageTotal(rows, offset, () => this.listImageChecks(1, 0)) };
  }

  private async imageCheckProducts(ids: string[]): Promise<Map<string, IGoldImageCheckProduct>> {
    const out = new Map<string, IGoldImageCheckProduct>();
    if (ids.length === 0) return out;
    const idList = sql.join(
      ids.map((id) => sql`${id}::uuid`),
      sql`, `,
    );
    const rows = await this.db.execute<{
      id: string;
      name: string;
      name_en: string | null;
      brand_name: string | null;
      listings: string[];
    }>(sql`
      select g.id, g.canonical_name name, g.canonical_name_en name_en, b.canonical_name brand_name,
             coalesce((select array_agg(distinct s.raw_string) from silver_products_gold_product l
                join silver_products s on s.id = l.silver_product_id where l.gold_product_id = g.id), '{}') listings
      from gold_products g left join brands b on b.id = g.brand_id
      where g.id in (${idList})`);
    const images = await this.db
      .select()
      .from(goldProductImages)
      .where(inArray(goldProductImages.goldProductId, ids))
      .orderBy(asc(goldProductImages.position), asc(goldProductImages.createdAt));
    for (const r of rows) {
      out.set(r.id, {
        id: r.id,
        name: r.name,
        nameEn: r.name_en,
        brandName: r.brand_name,
        listings: r.listings,
        images: images
          .filter((i) => i.goldProductId === r.id)
          .map((i) => ({
            id: i.id,
            url: i.url,
            position: i.position,
            source: i.source,
            sourceUrl: i.sourceUrl ?? undefined,
            replaceReason: i.replaceReason ?? undefined,
            shows: i.shows ?? undefined,
            sizeDiffers: i.sizeDiffers || undefined,
          })),
      });
    }
    return out;
  }

  /** Settles a photo check. `remove` deletes the image row and returns its
   *  URL for the controller to drop the file (unless another row uses it);
   *  `move` puts the image on the listing's product now (dropping it when
   *  that product already shows the same file) and closes the image's other
   *  pending checks. */
  async decideImageCheck(
    id: string,
    action: 'keep' | 'remove' | 'move',
    actorId: string,
  ): Promise<{ status: 'kept' | 'removed' | 'moved'; removedUrl?: string }> {
    const rows = await this.db.execute<{
      gold_image_id: string;
      gold_product_id: string;
      url: string;
      listing_gold_id: string | null;
    }>(sql`
      select k.gold_image_id, k.gold_product_id, i.url,
             (select l.gold_product_id from silver_products_gold_product l
               where l.silver_product_id = k.silver_product_id) listing_gold_id
      from gold_image_checks k join gold_product_images i on i.id = k.gold_image_id
      where k.id = ${id} and k.status = 'pending'`);
    const check = rows[0];
    if (!check) {
      throw new NotFoundException('Pending photo check not found');
    }
    const decide = (tx: Pick<TDrizzleDB, 'execute'>, status: string, whereImage: boolean) =>
      tx.execute(sql`
        update gold_image_checks set status = ${status}, decided_by = ${actorId}, decided_at = now()
        where ${whereImage ? sql`gold_image_id = ${check.gold_image_id} and status = 'pending'` : sql`id = ${id}`}`);
    if (action === 'keep') {
      await decide(this.db, 'kept', false);
      return { status: 'kept' };
    }
    if (action === 'remove') {
      // the image row goes; its checks keep their record (gold_image_id set null)
      await decide(this.db, 'removed', true);
      const { url } = await this.deleteGoldImage(check.gold_product_id, check.gold_image_id);
      return { status: 'removed', removedUrl: url };
    }
    const target = check.listing_gold_id;
    if (!target) {
      throw new BadRequestException('The listing has no gold product yet; the night run gives it one');
    }
    if (target === check.gold_product_id) {
      throw new BadRequestException('The listing is back on this product');
    }
    await this.db.transaction(async (tx) => {
      await tx.execute(sql`select 1 from gold_products where id in (${check.gold_product_id}, ${target}) order by id for update`);
      await decide(tx, 'moved', true);
      const [dup] = await tx.execute<{ id: string }>(
        sql`select id from gold_product_images where gold_product_id = ${target} and url = ${check.url}`,
      );
      if (dup) {
        await tx.execute(sql`delete from gold_product_images where id = ${check.gold_image_id}`);
      } else {
        await tx.execute(sql`
          update gold_product_images set gold_product_id = ${target},
            position = coalesce((select max(position) + 1 from gold_product_images where gold_product_id = ${target}), 0)
          where id = ${check.gold_image_id}`);
      }
      for (const goldId of [check.gold_product_id, target]) {
        await tx.execute(sql`
          with ordered as (
            select id, row_number() over (order by position, created_at) - 1 pos
            from gold_product_images where gold_product_id = ${goldId})
          update gold_product_images i set position = o.pos from ordered o where o.id = i.id`);
        await this.syncPrimaryImage(tx, goldId);
      }
    });
    return { status: 'moved' };
  }

  /** To review > Images: gold products with pending suggestions, most
   *  widely sold first, each with its listings and current images. */
  async listImageSuggestions(limit = 20, offset = 0): Promise<IPage<IGoldImageSuggestionGroup>> {
    const rows = await this.db.execute<{
      gold_product_id: string;
      gold_name: string;
      gold_name_en: string | null;
      chain_count: number;
      listings: string[];
      current_images: IGoldProductImage[];
      suggestions: { id: string; fileName: string; sourceUrl: string; note: string | null }[];
      total_count: number;
    }>(sql`
      with pending as (
        select gold_product_id,
               json_agg(json_build_object('id', id, 'fileName', file_name, 'sourceUrl', source_url, 'note', note)
                        order by created_at) suggestions
        from gold_image_suggestions where status = 'pending' group by gold_product_id)
      select count(*) over ()::int as total_count, g.id gold_product_id, g.canonical_name gold_name, g.canonical_name_en gold_name_en,
             (select count(distinct s.chain_id)::int from silver_products_gold_product sg
                join silver_products s on s.id = sg.silver_product_id where sg.gold_product_id = g.id) chain_count,
             coalesce((select array_agg(distinct s.raw_string) from silver_products_gold_product sg
                join silver_products s on s.id = sg.silver_product_id where sg.gold_product_id = g.id), '{}') listings,
             coalesce((select json_agg(json_build_object('id', i.id, 'url', i.url, 'position', i.position,
                                                         'source', i.source, 'sourceUrl', i.source_url,
                                                         'replaceReason', i.replace_reason,
                                                         'shows', i.shows, 'sizeDiffers', i.size_differs)
                                       order by i.position, i.created_at)
                       from gold_product_images i where i.gold_product_id = g.id), '[]') current_images,
             p.suggestions
      from pending p join gold_products g on g.id = p.gold_product_id
      order by chain_count desc, g.canonical_name
      limit ${limit} offset ${offset}`);
    const items = rows.map((r) => ({
      goldProductId: r.gold_product_id,
      goldName: r.gold_name,
      goldNameEn: r.gold_name_en,
      chainCount: r.chain_count,
      listings: r.listings,
      currentImages: r.current_images.map(toImage),
      suggestions: r.suggestions.map((x) => ({
        id: x.id,
        fileUrl: `/uploads/suggestions/${x.fileName}`,
        sourceUrl: x.sourceUrl,
        note: x.note,
      })),
    }));
    return { items, total: await pageTotal(rows, offset, () => this.listImageSuggestions(1, 0)) };
  }

  /** To review > Broken photo: gold products with an image the public site
   *  can't show, a local `/uploads/...` path that never reached R2 (an
   *  upload through an API without the CLOUDFLARE_R2_* settings), most
   *  chains first, in the Images tab's group shape: every current image
   *  with its Remove button, and the card's upload to replace it. */
  async listBrokenImages(limit = 20, offset = 0): Promise<IPage<IGoldImageSuggestionGroup>> {
    const rows = await this.db.execute<{
      gold_product_id: string;
      gold_name: string;
      gold_name_en: string | null;
      chain_count: number;
      listings: string[];
      current_images: IGoldProductImage[];
      total_count: number;
    }>(sql`
      select count(*) over ()::int as total_count, g.id gold_product_id, g.canonical_name gold_name, g.canonical_name_en gold_name_en,
             (select count(distinct s.chain_id)::int from silver_products_gold_product sg
                join silver_products s on s.id = sg.silver_product_id where sg.gold_product_id = g.id) chain_count,
             coalesce((select array_agg(distinct s.raw_string) from silver_products_gold_product sg
                join silver_products s on s.id = sg.silver_product_id where sg.gold_product_id = g.id), '{}') listings,
             coalesce((select json_agg(json_build_object('id', i.id, 'url', i.url, 'position', i.position,
                                                         'source', i.source, 'sourceUrl', i.source_url,
                                                         'replaceReason', i.replace_reason,
                                                         'shows', i.shows, 'sizeDiffers', i.size_differs)
                                       order by i.position, i.created_at)
                       from gold_product_images i where i.gold_product_id = g.id), '[]') current_images
      from gold_products g
      where exists (select 1 from gold_product_images i where i.gold_product_id = g.id and ${BROKEN_IMAGE_URL})
      order by chain_count desc, g.canonical_name
      limit ${limit} offset ${offset}`);
    const items = rows.map((r) => ({
      goldProductId: r.gold_product_id,
      goldName: r.gold_name,
      goldNameEn: r.gold_name_en,
      chainCount: r.chain_count,
      listings: r.listings,
      currentImages: r.current_images.map(toImage),
      suggestions: [],
    }));
    return { items, total: await pageTotal(rows, offset, () => this.listBrokenImages(1, 0)) };
  }

  /** To review > No photo: gold products with no image in the loose-goods
   *  departments (meat, fruit & vegetables, fish), most chains first, in the
   *  Images tab's group shape with no suggestions. `looseOnly` keeps the
   *  unbranded ones (counter meat, produce, fresh fish). */
  async listMissingImages(params: {
    department?: TMissingImageDepartment;
    looseOnly: boolean;
    limit: number;
    offset: number;
  }): Promise<IPage<IGoldImageSuggestionGroup>> {
    const roots = params.department ? [MISSING_IMAGE_DEPARTMENTS[params.department]] : Object.values(MISSING_IMAGE_DEPARTMENTS);
    const rows = await this.db.execute<{
      gold_product_id: string;
      gold_name: string;
      gold_name_en: string | null;
      chain_count: number;
      listings: string[];
      total_count: number;
    }>(sql`
      with recursive tree as (
        select id, name_en root from categories where parent_id is null and name_en in (${sql.join(roots.map((r) => sql`${r}`), sql`, `)})
        union all select c.id, tree.root from categories c join tree on c.parent_id = tree.id)
      select count(*) over ()::int as total_count, g.id gold_product_id, g.canonical_name gold_name, g.canonical_name_en gold_name_en,
             (select count(distinct s.chain_id)::int from silver_products_gold_product sg
                join silver_products s on s.id = sg.silver_product_id where sg.gold_product_id = g.id) chain_count,
             coalesce((select array_agg(distinct s.raw_string) from silver_products_gold_product sg
                join silver_products s on s.id = sg.silver_product_id where sg.gold_product_id = g.id), '{}') listings
      from gold_products g join tree on tree.id = g.category_id
      where not exists (select 1 from gold_product_images i where i.gold_product_id = g.id)
        and (${!params.looseOnly} or g.brand_id is null)
      order by chain_count desc, g.canonical_name
      limit ${params.limit} offset ${params.offset}`);
    const items = rows.map((r) => ({
      goldProductId: r.gold_product_id,
      goldName: r.gold_name,
      goldNameEn: r.gold_name_en,
      chainCount: r.chain_count,
      listings: r.listings,
      currentImages: [],
      suggestions: [],
    }));
    return { items, total: await pageTotal(rows, params.offset, () => this.listMissingImages({ ...params, limit: 1, offset: 0 })) };
  }

  /** A gold product's images in display order. */
  async goldImages(goldProductId: string): Promise<IGoldProductImage[]> {
    const rows = await this.db
      .select()
      .from(goldProductImages)
      .where(eq(goldProductImages.goldProductId, goldProductId))
      .orderBy(asc(goldProductImages.position), asc(goldProductImages.createdAt));
    return rows.map((i) => ({
      id: i.id,
      url: i.url,
      position: i.position,
      source: i.source,
      sourceUrl: i.sourceUrl ?? undefined,
      replaceReason: i.replaceReason ?? undefined,
      shows: i.shows ?? undefined,
      sizeDiffers: i.sizeDiffers || undefined,
    }));
  }

  /** To review > Copyright: gold products with an image staged for
   *  replacing, most widely sold first, in the Images tab's group shape
   *  (every current image, the staged ones carrying `replaceReason`). */
  async listCopyrightImages(limit = 20, offset = 0): Promise<IPage<IGoldImageSuggestionGroup>> {
    const rows = await this.db.execute<{
      gold_product_id: string;
      gold_name: string;
      gold_name_en: string | null;
      chain_count: number;
      listings: string[];
      current_images: (IGoldProductImage & { sourceUrl: string | null; replaceReason: string | null; shows: string | null })[];
      total_count: number;
    }>(sql`
      with staged as (select distinct gold_product_id from gold_product_images where replace_reason is not null)
      select count(*) over ()::int as total_count, g.id gold_product_id, g.canonical_name gold_name, g.canonical_name_en gold_name_en,
             (select count(distinct s.chain_id)::int from silver_products_gold_product sg
                join silver_products s on s.id = sg.silver_product_id where sg.gold_product_id = g.id) chain_count,
             coalesce((select array_agg(distinct s.raw_string) from silver_products_gold_product sg
                join silver_products s on s.id = sg.silver_product_id where sg.gold_product_id = g.id), '{}') listings,
             (select json_agg(json_build_object('id', i.id, 'url', i.url, 'position', i.position, 'source', i.source,
                                                'sourceUrl', i.source_url, 'replaceReason', i.replace_reason,
                                                         'shows', i.shows, 'sizeDiffers', i.size_differs)
                              order by i.position, i.created_at)
                from gold_product_images i where i.gold_product_id = g.id) current_images
      from staged st join gold_products g on g.id = st.gold_product_id
      order by chain_count desc, g.canonical_name
      limit ${limit} offset ${offset}`);
    const items = rows.map((r) => ({
      goldProductId: r.gold_product_id,
      goldName: r.gold_name,
      goldNameEn: r.gold_name_en,
      chainCount: r.chain_count,
      listings: r.listings,
      currentImages: r.current_images.map(toImage),
      suggestions: [],
    }));
    return { items, total: await pageTotal(rows, offset, () => this.listCopyrightImages(1, 0)) };
  }

  /** Stages an image for replacing (`replaceReason`) or clears it (null);
   *  `sourceUrl` records where it came from. */
  async flagGoldImage(
    goldProductId: string,
    imageId: string,
    replaceReason: string | null,
    sourceUrl?: string,
  ): Promise<IGoldProductWithMembers> {
    const updated = await this.db
      .update(goldProductImages)
      .set({ replaceReason, ...(sourceUrl ? { sourceUrl } : {}) })
      .where(and(eq(goldProductImages.id, imageId), eq(goldProductImages.goldProductId, goldProductId)))
      .returning({ id: goldProductImages.id });
    if (updated.length === 0) {
      throw new NotFoundException('Image not found');
    }
    return this.getGoldProduct(goldProductId);
  }

  /** Puts a new image where `imageId` was (same position, so a primary
   *  stays primary) and removes the old row; returns the product and the
   *  old URL (the controller deletes an uploaded file nothing else uses). */
  async replaceGoldImage(
    goldProductId: string,
    imageId: string,
    image: { url: string; source: string; sourceUrl?: string },
    actorId: string,
  ): Promise<{ product: IGoldProductWithMembers; url: string }> {
    const url = await this.db.transaction(async (tx) => {
      await tx.execute(sql`select 1 from gold_products where id = ${goldProductId} for update`);
      const [old] = await tx
        .delete(goldProductImages)
        .where(and(eq(goldProductImages.id, imageId), eq(goldProductImages.goldProductId, goldProductId)))
        .returning({ url: goldProductImages.url, position: goldProductImages.position });
      if (!old) {
        throw new NotFoundException('Image not found');
      }
      await tx.insert(goldProductImages).values({
        goldProductId,
        url: image.url,
        source: image.source,
        sourceUrl: image.sourceUrl ?? null,
        position: old.position,
        createdBy: actorId,
      });
      await this.syncPrimaryImage(tx, goldProductId);
      return old.url;
    });
    return { product: await this.getGoldProduct(goldProductId), url };
  }

  /** Whether any image row still points at this URL (reused photos share one). */
  async isImageUrlInUse(url: string): Promise<boolean> {
    const rows = await this.db
      .select({ id: goldProductImages.id })
      .from(goldProductImages)
      .where(eq(goldProductImages.url, url))
      .limit(1);
    return rows.length > 0;
  }

  /** A pending suggestion, for the controller to accept or reject. */
  async getPendingImageSuggestion(id: string) {
    const [row] = await this.db
      .select()
      .from(goldImageSuggestions)
      .where(and(eq(goldImageSuggestions.id, id), eq(goldImageSuggestions.status, 'pending')));
    if (!row) {
      throw new NotFoundException('Pending suggestion not found');
    }
    return row;
  }

  async markImageSuggestion(id: string, status: 'accepted' | 'rejected', actorId: string): Promise<void> {
    await this.db
      .update(goldImageSuggestions)
      .set({ status, decidedBy: actorId, decidedAt: new Date() })
      .where(eq(goldImageSuggestions.id, id));
  }

  /** To review > Brand images: brands with pending logo/image suggestions,
   *  the ones on most gold products first, each with its current logo and
   *  image and a few product names. */
  async listBrandImageSuggestions(limit = 20, offset = 0): Promise<IPage<IBrandImageSuggestionGroup>> {
    const rows = await this.db.execute<{
      brand_id: string;
      brand_name: string;
      brand_name_en: string | null;
      website_url: string | null;
      logo_url: string | null;
      image_url: string | null;
      gold_count: number;
      sample_products: string[];
      suggestions: { id: string; kind: 'logo' | 'image'; fileName: string; sourceUrl: string; note: string | null }[];
      total_count: number;
    }>(sql`
      with pending as (
        select brand_id,
               json_agg(json_build_object('id', id, 'kind', kind, 'fileName', file_name, 'sourceUrl', source_url, 'note', note)
                        order by kind, created_at) suggestions
        from brand_image_suggestions where status = 'pending' group by brand_id)
      select count(*) over ()::int as total_count, b.id brand_id, b.canonical_name brand_name,
             b.canonical_name_en brand_name_en, b.website_url, b.logo_url, b.image_url,
             (select count(*)::int from gold_products g where g.brand_id = b.id) gold_count,
             coalesce((select array_agg(x.name) from (select g.canonical_name name from gold_products g
                        where g.brand_id = b.id order by g.canonical_name limit 4) x), '{}') sample_products,
             p.suggestions
      from pending p join brands b on b.id = p.brand_id
      order by gold_count desc, b.canonical_name
      limit ${limit} offset ${offset}`);
    const items = rows.map((r) => ({
      brandId: r.brand_id,
      brandName: r.brand_name,
      brandNameEn: r.brand_name_en,
      websiteUrl: r.website_url,
      logoUrl: r.logo_url,
      imageUrl: r.image_url,
      goldCount: r.gold_count,
      sampleProducts: r.sample_products,
      suggestions: r.suggestions.map((x) => ({
        id: x.id,
        kind: x.kind,
        fileUrl: `/uploads/suggestions/${x.fileName}`,
        sourceUrl: x.sourceUrl,
        note: x.note,
      })),
    }));
    return { items, total: await pageTotal(rows, offset, () => this.listBrandImageSuggestions(1, 0)) };
  }

  /** A pending brand suggestion, for the controller to accept or reject. */
  async getPendingBrandImageSuggestion(id: string) {
    const [row] = await this.db
      .select()
      .from(brandImageSuggestions)
      .where(and(eq(brandImageSuggestions.id, id), eq(brandImageSuggestions.status, 'pending')));
    if (!row) {
      throw new NotFoundException('Pending suggestion not found');
    }
    return row;
  }

  async markBrandImageSuggestion(id: string, status: 'accepted' | 'rejected', actorId: string): Promise<void> {
    await this.db
      .update(brandImageSuggestions)
      .set({ status, decidedBy: actorId, decidedAt: new Date() })
      .where(eq(brandImageSuggestions.id, id));
  }

  /** a brand's current logo and image, for a decision's response */
  async brandAssets(brandId: string): Promise<{ logoUrl: string | null; imageUrl: string | null }> {
    const [row] = await this.db
      .select({ logoUrl: brands.logoUrl, imageUrl: brands.imageUrl })
      .from(brands)
      .where(eq(brands.id, brandId));
    return row ?? { logoUrl: null, imageUrl: null };
  }

  /** gold_products.image_url = the first image, or null. */
  private async syncPrimaryImage(tx: Pick<TDrizzleDB, 'execute'>, goldProductId: string): Promise<void> {
    await tx.execute(sql`
      update gold_products set image_url = (
        select url from gold_product_images where gold_product_id = ${goldProductId}
        order by position, created_at limit 1)
      where id = ${goldProductId}`);
  }

  /** "remove item" (Quality review's unlink): the member's listing leaves
   *  for a gold product of its own, through the shared split (manual link,
   *  rejected pair, recomputed brand and category), the same as the Gold
   *  page's Unlink. `memberId` is the silver_products_gold_product row. */
  async removeGoldMember(goldProductId: string, memberId: string): Promise<IGoldProductWithMembers> {
    const [member] = await this.db
      .select({ silverProductId: silverProductsGoldProduct.silverProductId })
      .from(silverProductsGoldProduct)
      .where(and(eq(silverProductsGoldProduct.id, memberId), eq(silverProductsGoldProduct.goldProductId, goldProductId)));
    if (!member) {
      throw new NotFoundException('Member not found on this gold product');
    }
    const { goldProductId: newGoldProductId } = await this.db.transaction((tx) => splitListing(tx, member.silverProductId));
    const hydrated = await this.hydrateGoldProducts([newGoldProductId]);
    const result = hydrated.get(newGoldProductId);
    if (!result) {
      throw new Error('Failed to hydrate newly split gold product');
    }
    return result;
  }

  /** "add item": either move an existing member (by its
   *  silver_products_gold_product row id) onto goldProductId, or attach a
   *  previously-unmatched silver_products row (by chainId+rawString) as a
   *  brand-new member. GOLD-layer equivalent of attachAlias(). */
  async attachGoldMember(goldProductId: string, input: TAttachAliasInput): Promise<IGoldProductWithMembers> {
    const [target] = await this.db.select({ id: goldProducts.id }).from(goldProducts).where(eq(goldProducts.id, goldProductId));
    if (!target) {
      throw new NotFoundException('Gold product not found');
    }

    if ('aliasId' in input) {
      const [member] = await this.db.select().from(silverProductsGoldProduct).where(eq(silverProductsGoldProduct.id, input.aliasId));
      if (!member) {
        throw new NotFoundException('Member not found');
      }
      if (member.goldProductId === goldProductId) {
        throw new BadRequestException('This item is already attached to this gold product');
      }
      await this.db.update(silverProductsGoldProduct).set({ goldProductId }).where(eq(silverProductsGoldProduct.id, input.aliasId));
    } else {
      const { chainId, rawString } = input;
      const [silverRow] = await this.db
        .select({ id: silverProducts.id })
        .from(silverProducts)
        .where(and(eq(silverProducts.chainId, chainId), eq(silverProducts.rawString, rawString)));
      if (!silverRow) {
        throw new NotFoundException('No silver_products row for this chain/raw string');
      }
      const [existingMember] = await this.db
        .select({ id: silverProductsGoldProduct.id })
        .from(silverProductsGoldProduct)
        .where(eq(silverProductsGoldProduct.silverProductId, silverRow.id));
      if (existingMember) {
        await this.db.update(silverProductsGoldProduct).set({ goldProductId }).where(eq(silverProductsGoldProduct.id, existingMember.id));
      } else {
        await this.db.insert(silverProductsGoldProduct).values({
          goldProductId,
          silverProductId: silverRow.id,
          confidence: '1',
          source: ProductAliasSourceEnum.Manual,
        });
      }
    }

    const hydrated = await this.hydrateGoldProducts([goldProductId]);
    const result = hydrated.get(goldProductId);
    if (!result) {
      throw new Error('Failed to hydrate gold product after attach');
    }
    return result;
  }

  /** raw silver_products rows not yet linked to any gold product, for the
   *  "add item" picker's raw-string path — GOLD-layer equivalent of
   *  searchUnmatched(). Scoped small for interactive search, same as that
   *  method (most of the catalog is matched automatically by
   *  build_gold_products.py; this surfaces whatever it hasn't reached
   *  yet, or a category-less row it can never reach — see that script's
   *  own module docstring). */
  async searchUnmatchedSilver(params: { chainId?: string; search?: string; limit?: number }) {
    const { chainId, search, limit = 30 } = params;

    const conditions = [sql`m.id is null`];
    if (chainId) {
      conditions.push(sql`sp.chain_id = ${chainId}`);
    }
    if (search) {
      // every word, in any order
      const match = nameSearch(search, [(p) => sql`sp.raw_string ilike ${p}`]);
      if (match) conditions.push(match);
    }

    const rows = await this.db.execute<{ chain_id: string; chain_slug: string; raw_string: string }>(sql`
      select sp.chain_id, c.slug as chain_slug, sp.raw_string
      from ${silverProducts} sp
      join ${chains} c on c.id = sp.chain_id
      left join ${silverProductsGoldProduct} m on m.silver_product_id = sp.id
      where ${sql.join(conditions, sql` and `)}
      order by sp.raw_string
      limit ${limit}
    `);

    return rows.map((r) => ({ chainId: r.chain_id, chainSlug: r.chain_slug, rawString: r.raw_string }));
  }

  /** direct port of build_gold_products.py's own apply_gold_merge() —
   *  reassigns every OTHER selected member's silver_products_gold_product
   *  row onto keeperGoldProductId, then deletes those now-empty gold
   *  products. Same existence-recheck-before-reassigning guard as
   *  mergeProducts(). */
  async mergeGoldProducts(keeperGoldProductId: string, memberGoldProductIds: string[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      await mergeGold(tx, keeperGoldProductId, memberGoldProductIds);
      await this.syncPrimaryImage(tx, keeperGoldProductId);
    });
  }

  async assignGoldCategory(goldProductId: string, categoryId: string): Promise<IGoldProductWithMembers> {
    const [category] = await this.db.select().from(categories).where(eq(categories.id, categoryId));
    if (!category) {
      throw new NotFoundException('Category not found');
    }
    const result = await this.db
      .update(goldProducts)
      .set({ categoryId })
      .where(eq(goldProducts.id, goldProductId))
      .returning({ id: goldProducts.id });
    if (result.length === 0) {
      throw new NotFoundException('Gold product not found');
    }

    const hydrated = await this.hydrateGoldProducts([goldProductId]);
    const hydratedResult = hydrated.get(goldProductId);
    if (!hydratedResult) {
      throw new Error('Failed to hydrate gold product after category assignment');
    }
    return hydratedResult;
  }

  /** GOLD-layer equivalent of categorySuggestions() — same trigram-nearest-
   *  neighbor shape, scoped to one category's own size (cost scales with
   *  category size, not full catalog), backed by
   *  gold_products_canonical_name_trgm_idx (GiST — see that index's own
   *  comment for why GIN wouldn't back the `<->` operator here). */
  async goldCategorySuggestions(categoryId: string, limit = 20): Promise<IGoldCategorySuggestion[]> {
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
      from gold_products member
      cross join lateral (
        select p.id, p.canonical_name
        from gold_products p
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

    const hydrated = await this.hydrateGoldProducts([...new Set(topRows.flatMap((r) => [r.candidate_id, r.matched_id]))]);
    const suggestions: IGoldCategorySuggestion[] = [];
    for (const row of topRows) {
      const product = hydrated.get(row.candidate_id);
      const matchedProduct = hydrated.get(row.matched_id);
      if (!product || !matchedProduct) continue;
      suggestions.push({ product, matchedProduct, score: row.score });
    }
    return suggestions;
  }

  /** GOLD-layer equivalent of similarProducts() — trigram nearest-
   *  neighbors on canonicalName, deliberately not category-scoped, same
   *  cross-category-duplicate-surfacing reasoning. */
  async similarGoldProducts(goldProductId: string, limit = 10): Promise<ISimilarGoldProduct[]> {
    const [target] = await this.db.select().from(goldProducts).where(eq(goldProducts.id, goldProductId));
    if (!target) {
      throw new NotFoundException('Gold product not found');
    }

    const rows = await this.db.execute<{ id: string; score: number }>(sql`
      select p.id, similarity(p.canonical_name, ${target.canonicalName}) as score
      from gold_products p
      where p.id != ${goldProductId}
      order by p.canonical_name <-> ${target.canonicalName}
      limit ${limit}
    `);

    const candidates = rows.filter((r) => r.score > 0.3);
    const hydrated = await this.hydrateGoldProducts(candidates.map((r) => r.id));
    return candidates
      .map((row) => {
        const product = hydrated.get(row.id);
        if (!product) return undefined;
        return { product, score: row.score };
      })
      .filter((s): s is ISimilarGoldProduct => s !== undefined);
  }

  /** shared filter-condition builder for listBrands/countBrands — kept in
   *  one place so the count always reflects exactly the same filter set
   *  the list itself uses, rather than two conditions lists drifting
   *  apart over time. */
  private buildBrandsConditions(
    params: Pick<IListBrandsParams, 'search' | 'checkRelatedProducts' | 'missingWebsite' | 'missingLogo' | 'missingImage' | 'logoPending'>,
  ) {
    const { search, checkRelatedProducts, missingWebsite, missingLogo, missingImage, logoPending } = params;
    const conditions = [];
    const match = nameSearch(search, [(p) => sql`${brands.canonicalName} ilike ${p}`]);
    if (match) conditions.push(match);
    if (checkRelatedProducts) conditions.push(eq(brands.checkRelatedProducts, true));
    if (missingWebsite) conditions.push(isNull(brands.websiteUrl));
    if (missingLogo) conditions.push(isNull(brands.logoUrl));
    if (missingImage) conditions.push(isNull(brands.imageUrl));
    if (logoPending) conditions.push(isNotNull(brands.logoSourceUrl));
    return conditions;
  }

  /** total brand count matching the SAME filters listBrands() applies —
   *  a separate query rather than piggybacking on listBrands' own result
   *  (that's page-limited by design) so the Brands page can show "N total"
   *  without fetching every row. */
  async countBrands(
    params: Pick<IListBrandsParams, 'search' | 'checkRelatedProducts' | 'missingWebsite' | 'missingLogo' | 'missingImage' | 'logoPending'>,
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
  async listBrands(params: IListBrandsParams, extra: SQL[] = []): Promise<IBrand[]> {
    const { limit = 50, offset = 0 } = params;
    const conditions: SQL[] = [...this.buildBrandsConditions(params), ...extra];

    // both counts come from grouped joins (one pass each), not a subquery
    // per brand: sorting every brand by per-row subqueries took a second.
    // Grouped first, so the one-to-many silver rows can't fan out the list.
    const silverCountSql = sql<number>`coalesce(sc.n, 0)::int`;
    // the brand's most widely sold gold product: release prep works top-down
    // by chain count, so the brands on products most shoppers see come first
    const maxChainsSql = sql<number | null>`bm.max_chains`;
    const silverCounts = sql`(select brand_id, count(*)::int n from silver_products
      where brand_id is not null group by brand_id) sc`;
    const brandMaxChains = sql`(select brand_id, max(n) max_chains from (
        select g.brand_id, count(distinct s.chain_id)::int n
        from gold_products g join silver_products_gold_product l on l.gold_product_id = g.id
        join silver_products s on s.id = l.silver_product_id
        where g.brand_id is not null group by g.id, g.brand_id) z group by brand_id) bm`;

    const rows = await this.db
      .select({
        id: brands.id,
        canonicalName: brands.canonicalName,
        canonicalNameEn: brands.canonicalNameEn,
        logoUrl: brands.logoUrl,
        imageUrl: brands.imageUrl,
        logoSourceUrl: brands.logoSourceUrl,
        websiteUrl: brands.websiteUrl,
        description: brands.description,
        notes: brands.notes,
        checkRelatedProducts: brands.checkRelatedProducts,
        manufacturerId: brands.manufacturerId,
        manufacturerName: manufacturers.name,
        privateLabelChainId: brands.privateLabelChainId,
        privateLabelChainName: chains.name,
        silverCount: silverCountSql,
        maxChains: maxChainsSql,
      })
      .from(brands)
      .leftJoin(manufacturers, eq(manufacturers.id, brands.manufacturerId))
      .leftJoin(chains, eq(chains.id, brands.privateLabelChainId))
      .leftJoin(silverCounts, sql`sc.brand_id = ${brands.id}`)
      .leftJoin(brandMaxChains, sql`bm.brand_id = ${brands.id}`)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(sql`${maxChainsSql} desc nulls last`, desc(silverCountSql), brands.canonicalName)
      .limit(limit)
      .offset(offset);

    const distributors = await this.loadDistributors(rows.map((r) => r.id));
    return rows.map((row) => ({
      ...this.toIBrand(row, row.silverCount, distributors.get(row.id)),
      maxChains: row.maxChains ?? undefined,
    }));
  }

  /** the Brands page: shared search (names, aliases, translations, either
   *  script), quick filters with counts, pages */
  async pageBrands(q: TAdminListQuery): Promise<IAdminPage<IBrand, BrandAdminFilterEnum>> {
    const filters = parseFilterKeys(q.filter, Object.values(BrandAdminFilterEnum));
    const conditions = [brandSearch(q.search), ...filters.map((f) => sql.raw(BRAND_FILTER_SQL[f]))].filter(
      (c): c is SQL => c !== undefined,
    );
    const [items, [counts]] = await Promise.all([
      this.listBrands({ limit: q.limit, offset: q.offset }, conditions),
      this.db.execute<Record<string, number>>(sql`select ${filterCountColumns(BRAND_FILTER_SQL)} from brands ${whereAll(conditions)}`),
    ]);
    return { items, ...splitCounts<BrandAdminFilterEnum>(counts) };
  }

  /** the Manufacturers page, same contract as pageBrands */
  async pageManufacturers(q: TAdminListQuery): Promise<IAdminPage<IManufacturer, ManufacturerAdminFilterEnum>> {
    const filters = parseFilterKeys(q.filter, Object.values(ManufacturerAdminFilterEnum));
    const conditions = [manufacturerSearch(q.search), ...filters.map((f) => sql.raw(MANUFACTURER_FILTER_SQL[f]))].filter(
      (c): c is SQL => c !== undefined,
    );
    const brandCountSql = sql<number>`(select count(*) from ${brands} where ${brands.manufacturerId} = ${sql.raw('manufacturers.id')})::int`;
    const [rows, [counts]] = await Promise.all([
      this.db
        .select({ row: manufacturers, brandCount: brandCountSql })
        .from(manufacturers)
        .where(conditions.length ? and(...conditions) : undefined)
        .orderBy(desc(brandCountSql), asc(manufacturers.name))
        .limit(q.limit)
        .offset(q.offset),
      this.db.execute<Record<string, number>>(
        sql`select ${filterCountColumns(MANUFACTURER_FILTER_SQL)} from manufacturers ${whereAll(conditions)}`,
      ),
    ]);
    return {
      items: rows.map(({ row, brandCount }) => this.toIManufacturer(row, brandCount)),
      ...splitCounts<ManufacturerAdminFilterEnum>(counts),
    };
  }

  /** every silver_products row linked to a brand — see IBrandProduct's
   *  own docstring for why this stays a lightweight, display-only shape
   *  rather than the full IGoldProductWithMembers hydration (this exists
   *  purely so an admin can eyeball "does this brand's product list make
   *  sense" before merging). */
  async getBrandProducts(brandId: string, limit = 20, offset = 0): Promise<IPage<IBrandProduct>> {
    const [brand] = await this.db.select({ id: brands.id }).from(brands).where(eq(brands.id, brandId));
    if (!brand) {
      throw new NotFoundException('Brand not found');
    }

    const silverRows = await this.db
      .select({
        id: silverProducts.id,
        canonicalName: silverProducts.canonicalName,
        rawString: silverProducts.rawString,
        chainSlug: chains.slug,
        categoryName: categories.name,
        total_count: sql<number>`count(*) over ()::int`,
      })
      .from(silverProducts)
      .innerJoin(chains, eq(chains.id, silverProducts.chainId))
      .leftJoin(categories, eq(categories.id, silverProducts.categoryId))
      .where(eq(silverProducts.brandId, brandId))
      .orderBy(silverProducts.canonicalName, silverProducts.id)
      .limit(limit)
      .offset(offset);

    const items = silverRows.map(
      (row): IBrandProduct => ({
        id: row.id,
        canonicalName: row.canonicalName,
        rawString: row.rawString,
        chainSlug: row.chainSlug,
        categoryName: row.categoryName ?? undefined,
      }),
    );
    return { items, total: await pageTotal(silverRows, offset, () => this.getBrandProducts(brandId, 1, 0)) };
  }

  /** ad hoc merge of any admin-picked set of brands — same "reassign every
   *  OTHER member's references onto the keeper, then delete those members"
   *  shape mergeProducts() already uses, extended to brand_aliases too
   *  (unlike products, a brand has a second referencing table whose own
   *  raw_text column is globally unique, so a member's alias that the
   *  keeper already holds under a different spelling gets dropped instead
   *  of reassigned — same conflict this session's dedupe_brands.py script
   *  hit and fixed live 2026-09-05). */
  async mergeBrands(keeperBrandId: string, memberBrandIds: string[], actorId: string): Promise<IBrand> {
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

        await tx
          .update(silverProducts)
          .set({ brandId: keeperBrandId, updatedBy: actorId, updatedByProvider: null, updatedByModel: null })
          .where(eq(silverProducts.brandId, memberId));
        // every other table pointing at the brand (gold, staging, reports) moves
        // too, else the delete below fails on gold_products' foreign key;
        // translations and image suggestions go with the member (cascade)
        await tx.update(goldProducts).set({ brandId: keeperBrandId }).where(eq(goldProducts.brandId, memberId));
        await tx.update(silverProductsStaging).set({ brandId: keeperBrandId }).where(eq(silverProductsStaging.brandId, memberId));
        await tx.update(brandAliasesStaging).set({ brandId: keeperBrandId }).where(eq(brandAliasesStaging.brandId, memberId));
        await tx.update(siteReports).set({ brandId: keeperBrandId }).where(eq(siteReports.brandId, memberId));
        // distributors move unless the keeper has the same company and country
        await tx.execute(sql`
          update ${brandDistributors} set brand_id = ${keeperBrandId}
          where brand_id = ${memberId}
            and (company_id, country) not in (
              select company_id, country from ${brandDistributors} where brand_id = ${keeperBrandId})
        `);
        await tx.delete(brandDistributors).where(eq(brandDistributors.brandId, memberId));
        // the keeper takes what it lacks (website, logo, image, maker, English name)
        await tx.execute(sql`
          update ${brands} k set
            website_url = coalesce(nullif(k.website_url, ''), m.website_url),
            logo_url = coalesce(k.logo_url, m.logo_url),
            image_url = coalesce(k.image_url, m.image_url),
            manufacturer_id = coalesce(k.manufacturer_id, m.manufacturer_id),
            canonical_name_en = coalesce(nullif(k.canonical_name_en, ''), m.canonical_name_en)
          from ${brands} m
          where k.id = ${keeperBrandId} and m.id = ${memberId}
        `);
        await tx.execute(sql`
          update ${brandAliases} set brand_id = ${keeperBrandId}
          where brand_id = ${memberId}
            and raw_text not in (select raw_text from ${brandAliases} where brand_id = ${keeperBrandId})
        `);
        await tx.delete(brandAliases).where(eq(brandAliases.brandId, memberId));
        const [member] = await tx.select({ name: brands.canonicalName }).from(brands).where(eq(brands.id, memberId));
        await tx.delete(brands).where(eq(brands.id, memberId));
        // the member's name keeps resolving to the keeper (as a rename does)
        if (member) {
          await tx.insert(brandAliases).values({ brandId: keeperBrandId, rawText: member.name }).onConflictDoNothing();
        }
      }
    });

    return this.getBrand(keeperBrandId);
  }

  async updateBrand(brandId: string, body: TUpdateBrandInput): Promise<IBrand> {
    const patch: Partial<typeof brands.$inferInsert> = {};
    if (body.canonicalNameEn !== undefined) patch.canonicalNameEn = body.canonicalNameEn || null;
    if (body.canonicalName !== undefined) {
      const [current] = await this.db.select({ name: brands.canonicalName }).from(brands).where(eq(brands.id, brandId));
      if (current && current.name !== body.canonicalName) {
        patch.canonicalName = body.canonicalName;
        // the old name stays an alias, so listings keep resolving to the brand
        await this.db.insert(brandAliases).values({ brandId, rawText: current.name }).onConflictDoNothing();
      }
    }
    if (body.websiteUrl !== undefined) patch.websiteUrl = body.websiteUrl;
    if (body.checkRelatedProducts !== undefined) patch.checkRelatedProducts = body.checkRelatedProducts;
    if (body.description !== undefined) patch.description = body.description;
    if (body.notes !== undefined) patch.notes = body.notes;
    if (body.manufacturerId !== undefined) {
      if (body.manufacturerId) {
        const [maker] = await this.db.select({ id: manufacturers.id }).from(manufacturers).where(eq(manufacturers.id, body.manufacturerId));
        if (!maker) {
          throw new BadRequestException('Manufacturer not found');
        }
      }
      patch.manufacturerId = body.manufacturerId;
    }
    if (body.privateLabelChainId !== undefined) {
      if (body.privateLabelChainId) {
        const [chain] = await this.db.select({ id: chains.id }).from(chains).where(eq(chains.id, body.privateLabelChainId));
        if (!chain) {
          throw new BadRequestException('Chain not found');
        }
      }
      patch.privateLabelChainId = body.privateLabelChainId;
    }
    const [updated] = await this.db.update(brands).set(patch).where(eq(brands.id, brandId)).returning({ id: brands.id });
    if (!updated) {
      throw new NotFoundException('Brand not found');
    }
    return this.getBrand(brandId);
  }

  /** manual admin create — the resolution queue's "create new brand"
   *  action (see listUnresolvedProducts/resolveBrand below). Deliberately
   *  minimal: no alias here, resolveBrand() attaches one right after using
   *  the row's own brandRaw text, same "keep each function's own job
   *  narrow" shape mergeBrands/mergeProducts already use. */
  async createBrand(body: TCreateBrandInput): Promise<IBrand> {
    try {
      const [created] = await this.db
        .insert(brands)
        .values({ canonicalName: body.canonicalName, websiteUrl: body.websiteUrl ?? undefined })
        .returning({ id: brands.id });
      return this.getBrand(created.id);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new BadRequestException(`A brand named "${body.canonicalName}" already exists`);
      }
      throw error;
    }
  }

  /** shared by both upload endpoints (logo vs image) — same "which
   *  column" branch, everything else identical. */
  async updateBrandAsset(brandId: string, field: 'logoUrl' | 'imageUrl', url: string, logoOnDark?: boolean): Promise<IBrand> {
    const [updated] = await this.db
      .update(brands)
      // an uploaded logo settles a pending logo source (the Brands page's "Logo to upload")
      .set(field === 'logoUrl' ? { logoUrl: url, logoSourceUrl: null, logoOnDark: logoOnDark ?? false } : { imageUrl: url })
      .where(eq(brands.id, brandId))
      .returning({ id: brands.id });
    if (!updated) {
      throw new NotFoundException('Brand not found');
    }
    return this.getBrand(brandId);
  }

  /** one brand with its manufacturer name and product count — what every
   *  single-brand write endpoint returns. */
  private async getBrand(brandId: string): Promise<IBrand> {
    const [row] = await this.db
      .select({
        id: brands.id,
        canonicalName: brands.canonicalName,
        canonicalNameEn: brands.canonicalNameEn,
        logoUrl: brands.logoUrl,
        imageUrl: brands.imageUrl,
        logoSourceUrl: brands.logoSourceUrl,
        websiteUrl: brands.websiteUrl,
        description: brands.description,
        notes: brands.notes,
        checkRelatedProducts: brands.checkRelatedProducts,
        manufacturerId: brands.manufacturerId,
        manufacturerName: manufacturers.name,
        privateLabelChainId: brands.privateLabelChainId,
        privateLabelChainName: chains.name,
      })
      .from(brands)
      .leftJoin(manufacturers, eq(manufacturers.id, brands.manufacturerId))
      .leftJoin(chains, eq(chains.id, brands.privateLabelChainId))
      .where(eq(brands.id, brandId));
    if (!row) {
      throw new NotFoundException('Brand not found');
    }
    const [count, distributors] = await Promise.all([this.countBrandProducts(brandId), this.loadDistributors([brandId])]);
    return this.toIBrand(row, count, distributors.get(brandId));
  }

  /** each brand's distributors (brand_distributors), MK first, then by country */
  private async loadDistributors(brandIds: string[]): Promise<Map<string, IBrandDistributor[]>> {
    const out = new Map<string, IBrandDistributor[]>();
    if (!brandIds.length) return out;
    const rows = await this.db
      .select({
        id: brandDistributors.id,
        brandId: brandDistributors.brandId,
        companyId: brandDistributors.companyId,
        companyName: manufacturers.name,
        country: brandDistributors.country,
        sourceUrl: brandDistributors.sourceUrl,
      })
      .from(brandDistributors)
      .innerJoin(manufacturers, eq(manufacturers.id, brandDistributors.companyId))
      .where(inArray(brandDistributors.brandId, brandIds))
      .orderBy(sql`${brandDistributors.country} <> 'MK'`, brandDistributors.country, manufacturers.name);
    for (const r of rows) {
      const list = out.get(r.brandId) ?? [];
      list.push({
        id: r.id,
        companyId: r.companyId,
        companyName: r.companyName,
        country: r.country as IBrandDistributor['country'],
        sourceUrl: r.sourceUrl ?? undefined,
      });
      out.set(r.brandId, list);
    }
    return out;
  }

  /** records who distributes a brand in a country (one row per brand,
   *  company and country; adding it again updates the evidence) */
  async addBrandDistributor(brandId: string, body: TAddBrandDistributorInput): Promise<IBrand> {
    const [company] = await this.db.select({ id: manufacturers.id }).from(manufacturers).where(eq(manufacturers.id, body.companyId));
    if (!company) throw new BadRequestException('Company not found');
    const [brand] = await this.db.select({ id: brands.id }).from(brands).where(eq(brands.id, brandId));
    if (!brand) throw new NotFoundException('Brand not found');
    await this.db
      .insert(brandDistributors)
      .values({ brandId, companyId: body.companyId, country: body.country, sourceUrl: body.sourceUrl ?? null })
      .onConflictDoUpdate({
        target: [brandDistributors.brandId, brandDistributors.companyId, brandDistributors.country],
        set: { sourceUrl: body.sourceUrl ?? null },
      });
    return this.getBrand(brandId);
  }

  async removeBrandDistributor(brandId: string, distributorId: string): Promise<IBrand> {
    const [removed] = await this.db
      .delete(brandDistributors)
      .where(and(eq(brandDistributors.id, distributorId), eq(brandDistributors.brandId, brandId)))
      .returning({ id: brandDistributors.id });
    if (!removed) throw new NotFoundException('Distributor not found');
    return this.getBrand(brandId);
  }

  /** admin manufacturers list/picker — brand-count-sorted, same "biggest
   *  first" ordering as listBrands. */
  async listManufacturers(params: { search?: string; limit?: number; offset?: number }): Promise<IManufacturer[]> {
    const { search, limit = 50, offset = 0 } = params;
    const brandCountSql = sql<number>`(select count(*) from ${brands} where ${brands.manufacturerId} = ${sql.raw('manufacturers.id')})::int`;
    const rows = await this.db
      .select({ row: manufacturers, brandCount: brandCountSql })
      .from(manufacturers)
      .where(nameSearch(search, [(p) => sql`${manufacturers.name} ilike ${p}`, (p) => sql`${manufacturers.nameEn} ilike ${p}`]))
      .orderBy(desc(brandCountSql), asc(manufacturers.name))
      .limit(limit)
      .offset(offset);
    return rows.map(({ row, brandCount }) => this.toIManufacturer(row, brandCount));
  }

  async createManufacturer(body: TCreateManufacturerInput): Promise<IManufacturer> {
    try {
      const [created] = await this.db.insert(manufacturers).values({ ...body, kind: body.kind as CompanyKindEnum | null | undefined }).returning();
      return this.toIManufacturer(created, 0);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new BadRequestException(`A manufacturer named "${body.name}" already exists`);
      }
      throw error;
    }
  }

  async updateManufacturer(manufacturerId: string, body: TUpdateManufacturerInput): Promise<IManufacturer> {
    try {
      const [updated] = await this.db.update(manufacturers).set({ ...body, kind: body.kind as CompanyKindEnum | null | undefined }).where(eq(manufacturers.id, manufacturerId)).returning();
      if (!updated) {
        throw new NotFoundException('Manufacturer not found');
      }
      const [{ brandCount }] = await this.db
        .select({ brandCount: sql<number>`count(*)::int` })
        .from(brands)
        .where(eq(brands.manufacturerId, manufacturerId));
      return this.toIManufacturer(updated, brandCount);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new BadRequestException(`A manufacturer named "${body.name}" already exists`);
      }
      throw error;
    }
  }

  /** an uploaded maker logo (and whether it needs the dark plate) */
  async updateManufacturerLogo(manufacturerId: string, url: string, logoOnDark: boolean): Promise<IManufacturer> {
    const [updated] = await this.db
      .update(manufacturers)
      .set({ logoUrl: url, logoOnDark })
      .where(eq(manufacturers.id, manufacturerId))
      .returning();
    if (!updated) {
      throw new NotFoundException('Manufacturer not found');
    }
    const [{ brandCount }] = await this.db
      .select({ brandCount: sql<number>`count(*)::int` })
      .from(brands)
      .where(eq(brands.manufacturerId, manufacturerId));
    return this.toIManufacturer(updated, brandCount);
  }

  /** the brands a manufacturer makes, for its row on the Manufacturers page */
  async getManufacturerBrands(manufacturerId: string, limit = 20, offset = 0): Promise<IPage<IBrand>> {
    const rows = await this.db
      .select({ id: brands.id, total_count: sql<number>`count(*) over ()::int` })
      .from(brands)
      .where(eq(brands.manufacturerId, manufacturerId))
      .orderBy(brands.canonicalName, brands.id)
      .limit(limit)
      .offset(offset);
    const items = await Promise.all(rows.map((row) => this.getBrand(row.id)));
    return { items, total: await pageTotal(rows, offset, () => this.getManufacturerBrands(manufacturerId, 1, 0)) };
  }

  private async countBrandProducts(brandId: string): Promise<number> {
    const [{ silverCount }] = await this.db
      .select({ silverCount: sql<number>`count(*)::int` })
      .from(silverProducts)
      .where(eq(silverProducts.brandId, brandId));
    return silverCount;
  }

  /** the resolution queue's list — silver_products rows still needing a
   *  human decision on ONE axis at a time (brandStatus OR saleType, never
   *  both at once — a row can be undetermined on both, but the reviewer
   *  picks which axis to work through). `kind: 'brand'` is ordered with a
   *  real brandRaw hint first (e.g. "Перутнина") — those are the
   *  immediately actionable ones, versus a row with no brand-looking text
   *  at all that just hasn't been looked at yet. */
  async listUnresolvedProducts(params: {
    kind: 'brand' | 'saleType';
    categoryId?: string;
    chainId?: string;
    search?: string;
    limit?: number;
    offset?: number;
  }): Promise<IUnresolvedProduct[]> {
    const { kind, categoryId, chainId, search, limit = 50, offset = 0 } = params;
    const conditions = [
      kind === 'brand'
        ? eq(silverProducts.brandStatus, BrandMatchStatusEnum.Undetermined)
        : eq(silverProducts.saleType, SaleTypeEnum.Undetermined),
    ];
    if (categoryId) conditions.push(eq(silverProducts.categoryId, categoryId));
    if (chainId) conditions.push(eq(silverProducts.chainId, chainId));
    const match = nameSearch(search, [(p) => sql`${silverProducts.rawString} ilike ${p}`, (p) => sql`${silverProducts.brandRaw} ilike ${p}`]);
    if (match) conditions.push(match);

    const orderBy =
      kind === 'brand'
        ? [sql`${silverProducts.brandRaw} is null`, asc(silverProducts.rawString)]
        : [asc(silverProducts.rawString)];

    const rows = await this.db
      .select({
        id: silverProducts.id,
        rawString: silverProducts.rawString,
        chainSlug: chains.slug,
        categoryName: categories.name,
        saleType: silverProducts.saleType,
        brandStatus: silverProducts.brandStatus,
        brandRaw: silverProducts.brandRaw,
      })
      .from(silverProducts)
      .innerJoin(chains, eq(chains.id, silverProducts.chainId))
      .leftJoin(categories, eq(categories.id, silverProducts.categoryId))
      .where(and(...conditions))
      .orderBy(...orderBy)
      .limit(limit)
      .offset(offset);

    return rows.map((row) => this.toIUnresolvedProduct(row));
  }

  /** the resolution queue's per-row brand decision. Confirming "unbranded"
   *  only ever moves brandStatus forward from undetermined — same
   *  discipline classify_sale_type.py's own writes use. Linking to an
   *  existing brand also attaches this row's brandRaw text as a new alias
   *  (if it has one and the brand doesn't already hold it) so the SAME
   *  raw text resolves automatically next time — same conflict handling
   *  mergeBrands()/dedupe_brands.py's merge_brand() already use for
   *  brand_aliases.raw_text's global uniqueness. */
  async resolveBrand(productId: string, body: TResolveBrandInput, actorId: string): Promise<IUnresolvedProduct> {
    const [row] = await this.db
      .select({ id: silverProducts.id, brandRaw: silverProducts.brandRaw })
      .from(silverProducts)
      .where(eq(silverProducts.id, productId));
    if (!row) {
      throw new NotFoundException('Product not found');
    }

    if ('unbranded' in body) {
      await this.db
        .update(silverProducts)
        .set({ brandId: null, brandStatus: BrandMatchStatusEnum.Unbranded, brandReview: null, updatedBy: actorId, updatedByProvider: null, updatedByModel: null })
        .where(eq(silverProducts.id, productId));
      await this.recomputeLinkedGold(productId);
      return this.getUnresolvedProduct(productId);
    }

    const [brand] = await this.db.select({ id: brands.id }).from(brands).where(eq(brands.id, body.brandId));
    if (!brand) {
      throw new NotFoundException('Brand not found');
    }

    await this.db.transaction(async (tx) => {
      await tx
        .update(silverProducts)
        .set({ brandId: body.brandId, brandStatus: BrandMatchStatusEnum.Matched, brandReview: null, updatedBy: actorId, updatedByProvider: null, updatedByModel: null })
        .where(eq(silverProducts.id, productId));
      if (row.brandRaw) {
        await tx.insert(brandAliases).values({ brandId: body.brandId, rawText: row.brandRaw }).onConflictDoNothing();
      }
    });
    await this.recomputeLinkedGold(productId);

    return this.getUnresolvedProduct(productId);
  }

  /** the gold product a silver row is in takes its brand from its members */
  private async recomputeLinkedGold(silverId: string): Promise<void> {
    const links = await this.db.execute<{ gid: string }>(
      sql`select gold_product_id::text as gid from silver_products_gold_product where silver_product_id = ${silverId}::uuid`,
    );
    for (const l of links) await recomputeGoldAttributes(this.db, l.gid);
  }

  async setSaleType(
    productId: string,
    saleType: TSetSaleTypeInput['saleType'],
    actorId: string,
  ): Promise<IUnresolvedProduct> {
    // setSaleTypeSchema's zod z.enum() produces a plain string-literal
    // union, not the SaleTypeEnum type the column is declared against —
    // the runtime values are identical (zod's literals mirror the enum's
    // own string values exactly), so this cast is safe, not a guess.
    const [updated] = await this.db
      .update(silverProducts)
      .set({ saleType: saleType as SaleTypeEnum, updatedBy: actorId, updatedByProvider: null, updatedByModel: null })
      .where(eq(silverProducts.id, productId))
      .returning({ id: silverProducts.id });
    if (!updated) {
      throw new NotFoundException('Product not found');
    }
    return this.getUnresolvedProduct(productId);
  }

  private async getUnresolvedProduct(productId: string): Promise<IUnresolvedProduct> {
    const [row] = await this.db
      .select({
        id: silverProducts.id,
        rawString: silverProducts.rawString,
        chainSlug: chains.slug,
        categoryName: categories.name,
        saleType: silverProducts.saleType,
        brandStatus: silverProducts.brandStatus,
        brandRaw: silverProducts.brandRaw,
      })
      .from(silverProducts)
      .innerJoin(chains, eq(chains.id, silverProducts.chainId))
      .leftJoin(categories, eq(categories.id, silverProducts.categoryId))
      .where(eq(silverProducts.id, productId));
    if (!row) {
      throw new NotFoundException('Product not found');
    }
    return this.toIUnresolvedProduct(row);
  }

  private toIUnresolvedProduct(row: {
    id: string;
    rawString: string;
    chainSlug: string;
    categoryName: string | null;
    saleType: SaleTypeEnum;
    brandStatus: BrandMatchStatusEnum;
    brandRaw: string | null;
  }): IUnresolvedProduct {
    return {
      id: row.id,
      rawString: row.rawString,
      chainSlug: row.chainSlug,
      categoryName: row.categoryName ?? undefined,
      saleType: row.saleType,
      brandStatus: row.brandStatus,
      brandRaw: row.brandRaw ?? undefined,
    };
  }

  private toIBrand(
    row: {
      id: string;
      canonicalName: string;
      canonicalNameEn: string | null;
      logoUrl: string | null;
      imageUrl: string | null;
      logoSourceUrl: string | null;
      websiteUrl: string | null;
      description: string | null;
      notes: string | null;
      checkRelatedProducts: boolean;
      manufacturerId: string | null;
      manufacturerName: string | null;
      privateLabelChainId: string | null;
      privateLabelChainName: string | null;
    },
    productCount: number,
    distributors: IBrandDistributor[] = [],
  ): IBrand {
    return {
      id: row.id,
      canonicalName: row.canonicalName,
      canonicalNameEn: row.canonicalNameEn ?? undefined,
      logoUrl: row.logoUrl ?? undefined,
      imageUrl: row.imageUrl ?? undefined,
      logoSourceUrl: row.logoSourceUrl ?? undefined,
      websiteUrl: row.websiteUrl ?? undefined,
      description: row.description ?? undefined,
      notes: row.notes ?? undefined,
      checkRelatedProducts: row.checkRelatedProducts,
      manufacturerId: row.manufacturerId ?? undefined,
      manufacturerName: row.manufacturerName ?? undefined,
      distributors,
      privateLabelChainId: row.privateLabelChainId ?? undefined,
      privateLabelChainName: row.privateLabelChainName ?? undefined,
      productCount,
    };
  }

  private toIManufacturer(row: typeof manufacturers.$inferSelect, brandCount: number): IManufacturer {
    return {
      id: row.id,
      name: row.name,
      nameEn: row.nameEn ?? undefined,
      country: row.country ?? undefined,
      websiteUrl: row.websiteUrl ?? undefined,
      logoUrl: row.logoUrl ?? undefined,
      kind: row.kind ?? undefined,
      gs1Prefix: row.gs1Prefix ?? undefined,
      notes: row.notes ?? undefined,
      brandCount,
    };
  }
}
