import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { OnApplicationBootstrap } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';
import type {
  IChainFlyer,
  IChainDirectory,
  IBrandDirectoryProduct,
  ILandingProductRows,
  IChainStore,
  ILandingBrandDirectory,
  ILandingBrandRows,
  ILandingBrandRef,
  ILandingCategoryRef,
  ILandingChainRef,
  ILandingDeals,
  ILandingDealsPage,
  ILandingHero,
  ILandingHeroChains,
  ILandingOffer,
  IProductAsideStores,
  IProductChainStores,
  IProductStoreAvailability,
  ILandingProduct,
  ILandingProductsPage,
  ILandingSlide,
  IBrandPage,
  ICompanyDirectory,
  ICompanyPage,
  ICompanyBrand,
  ICatalogBrand,
  ICatalogManufacturer,
  CompanyKindEnum,
  IChainPage,
  ISitemapEntries,
  IProductPage,
  IProductPackRef,
  IProductPriceCheck,
  IProductPriceCheckResult,
  IProductPriceChecks,
  IProductPriceHistory,
  IProductRedirect,
  TLandingDeal,
  ILandingBrandsPage,
  ILandingDepartmentRef,
  IProductSimilarOptions,
  TSimilarBy,
  ILandingPriceMoves,
} from '@smetka/shared-types';
import type {
  TLandingProductRowsQuery,
  TLandingBrandDirectoryQuery,
  TLandingBrandsQuery,
  TLandingDealsQuery,
  TLandingCompanyDealsQuery,
  TLandingCompanyDirectoryQuery,
  TLandingProductsQuery,
  TLandingSimilarQuery,
} from '@smetka/validation';
import { SIMILAR_BY } from '@smetka/validation';

import { isBarcode } from '../../common/search/barcode.helpers.js';
import { searchVariants } from '../../common/search/mk-translit.helpers.js';
import { escapeLike } from '../../common/search/admin-search.helpers.js';
import { FUZZY_MIN_WORD_LENGTH, searchWords } from '../../common/search/search-skeleton.helpers.js';
import { loadOldListDates } from '../../common/chain-lists/chain-list-dates.js';
import { loadOnlineOffers, loadOnlineShop } from './online-shops.queries.js';
import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { skopjeDay, storeOpenDays, type IStoreDayHours } from '../shop/shop-hours.helpers.js';
import {
  MIN_DEALS_FOR_FILTER,
  CHAIN_BRANDS,
  HERO_BRANDS,
  SECTION_BRANDS,
  PRODUCT_ROW_SIZE,
  CHAIN_DIRECTORY_PRODUCTS,
  BRAND_DIRECTORY_PRODUCTS, BRAND_ROW_SIZE, BRAND_ROWS_PARALLEL,
  BRAND_SHOWCASE_SIZE,
  HERO_CACHE_MS,
  PRICE_LEVEL_MIN_COMPARED,
  PRICE_MOVE_MIN_SHARE,
  PRICE_MOVES_MIN_COMPARED,
  PRICE_CHECK_CACHE_MAX,
  PRICE_CHECK_CACHE_MS,
  HERO_CHAIN_SLUGS,
  COUNT_FACT_DEPARTMENTS_EN,
  HIGHLIGHT_DEPARTMENTS_EN,
  MIN_CHAINS_FOR_SAVER,
  OFFERS_PER_DEAL,
  MIN_SAVER_RATIO,
  PRODUCTS_PER_HIGHLIGHT,
  PROMO_DISCOUNT_BAND,
  LANDING_PRODUCTS_WARM_PAGE_SIZE, PRODUCT_CACHE_MAX_ENTRIES, PRODUCT_LABEL_ENABLED, NEW_PRODUCT_DAYS, NEW_PRODUCT_CHAIN_TRUST_DAYS } from './landing.constants.js';
import {
  attachBrands,
  type IProductBrands,
  attachImages,
  compareProduct,
  dealChainFirst,
  interleaveDeals,
  matchesSearch,
  pickHighlights,
  priceLevels,
  priceMovesByChain,
  priceCheckOf,
  priceHistorySteps,
  type IPriceRun,
  posnoOf,
  productsKey,
  sizeLabelOf,
  storeCities,
  toChainStore,
  toOffer,
  withDiscountCheck,
  checkedRegular,
  withAvailability,
  withPriceRange,
  EXACT_GEOCODE_CONFIDENCE,
  heroSlideOrder,
  newProductLists,
  dealsOfBrands,
  companyBrandGroups,
} from './landing.helpers.js';
import { SAME_PRODUCT_MIN, similarName } from './similar-name.helpers.js';

import type { ICompareOfferRow, IDepartmentProducts, IDepartmentStatRow, TStoreRow, INewProducts } from './landing.helpers.js';
import { COLLECTION_BY_SLUG } from './collections.constants.js';
import { collectionGoldIds, collectionLeadOf } from './collections.queries.js';

// the manufacturer card lists this many of the company's brands (one more
// than it shows, so the brand the page is about can be left out)
const COMPANY_CARD_BRANDS = 5;
/** brands (logos) on each /companies card */
const COMPANY_DIRECTORY_BRANDS = 6;

// the sitemap changes when gold is released, at most daily
const SITEMAP_CACHE_MS = 60 * 60 * 1000;

// the gold's names in the search spelling (search-skeleton.helpers.ts); the
// same expression as migration 0097's index, so the index is used
const GOLD_SEARCH_TEXT = sql.raw(`search_skeleton(gs.canonical_name || ' ' || coalesce(gs.canonical_name_en, ''))`);

/** a search word against one text in the search spelling: a substring
 *  (`atStart`: from the start of a word), or for a long word also a near
 *  spelling (typos, endings) */
const wordMatch = (word: string, text: SQL, atStart = false): SQL => {
  const exact = atStart ? sql`${text} ~ ${`\\m${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`}` : sql`${text} like ${`%${escapeLike(word)}%`}`;
  return word.length >= FUZZY_MIN_WORD_LENGTH ? sql`(${exact} or ${word} <<% ${text})` : exact;
};

/** every word of `q` must be found, in any order, whatever the script or
 *  č/š/ž ("milka cokolado" = "чоколада милка"), in one of: the gold's
 *  Macedonian or English name, its name in another language
 *  (gold_product_translations: Albanian, Serbian), or the Albanian name of
 *  its own category ("qumësht" finds the milk; never a whole department).
 *  Long words also match a near spelling. */
const searchFilter = (q?: string) => {
  // UPC-A is also reported as EAN-13 with a leading zero on iOS.
  if (isBarcode(q)) {
    const alternate = q.length === 12 ? '0' + q : /^0\d{12}$/.test(q) ? q.slice(1) : q;
    return sql`and g.id in (select gold_product_id from gold_product_barcodes where barcode in (${q}, ${alternate}))`;
  }
  const words = searchWords(q);
  if (!words.length) return sql``;
  // one id list per word, each part through its own index, rather than an
  // "or exists" per row (that took a second a search)
  return sql.join(
    words.map(
      (word) => sql`and g.id in (
        select gs.id from gold_products gs where ${wordMatch(word, GOLD_SEARCH_TEXT)}
        union
        select st.gold_product_id from gold_product_translations st
        where st.name is not null and ${wordMatch(word, sql`search_skeleton(st.name)`)}
        union
        select gs.id from gold_products gs
        where gs.category_id in (select sc.category_id from category_translations sc
                                 join categories scc on scc.id = sc.category_id and scc.parent_id is not null
                                 where sc.locale = 'sq' and sc.name is not null and ${wordMatch(word, sql`search_skeleton(sc.name)`, true)}))`,
    ),
    sql` `,
  );
};

/** how close gold `g` is to the search, 0-1, for the order: 1 when every
 *  long word is in its name, but for its last letter (the ending: "чоколадо"
 *  is "чоколада"), or it matched some other way (another language, its
 *  category); less for a near spelling, so "mediqube" lists
 *  Medicube before "Magic". Undefined when no word can match loosely. */
const searchCloseness = (q?: string): SQL | undefined => {
  if (isBarcode(q)) return undefined;
  const words = searchWords(q).filter((w) => w.length >= FUZZY_MIN_WORD_LENGTH);
  if (!words.length) return undefined;
  const text = sql.raw(`search_skeleton(g.canonical_name || ' ' || coalesce(g.canonical_name_en, ''))`);
  const scores = words.map(
    (w) => sql`case when ${text} like ${`%${escapeLike(w.slice(0, -1))}%`} or not (${w} <<% ${text}) then 1
                    else round(strict_word_similarity(${w}, ${text})::numeric, 1) end`,
  );
  return sql`least(${sql.join(scores, sql`, `)})`;
};

const isoDate = (v: unknown): string | undefined => {
  if (!v) return undefined;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).slice(0, 10);
};

/** every deal today, by department and interleaved ("All"); cached and
 *  paged by `dealsPage` */
interface IDealDepartment {
  id: string;
  name: string;
  nameEn: string;
  nameSq?: string;
  deals: TLandingDeal[];
}
/** a cache that hands out the last value while it rebuilds, so only the
 *  very first visitor after a start waits */
interface ICacheSlot<T> {
  at?: number;
  value?: T;
  pending?: Promise<T>;
}

interface IHeroBase {
  day?: string;
  slides: Pick<ILandingSlide, 'chain' | 'flyers'>[];
  heroIds: Set<string>;
}

interface IDealLists {
  day?: string;
  all: TLandingDeal[];
  /** every deal, departments with too few for a filter too (the company page) */
  every: TLandingDeal[];
  departments: IDealDepartment[];
}

/** keeps a brand's product rows to the ones this chain lists (the chain
 *  page's brand section); nothing when no chain is given */
/** joins `categories c` to keep a query over `gold_products g` to one
 *  department (nothing without one) */
const inDepartment = (departmentId?: string) =>
  departmentId
    ? sql`join categories c on c.id = g.category_id and coalesce(c.parent_id, c.id) = ${departmentId}::uuid`
    : sql``;

/** true for the `gold_products g` the compare list shows: priced by an
 *  enabled chain on the latest price day (products()'s rule). The counts on
 *  chips and cards use it, so they match the list they open. */
const PRICED_ON_LATEST_DAY = sql`g.id in (
  select gcp.gold_product_id from gold_chain_prices gcp join chains ch on ch.id = gcp.chain_id and ch.enabled
  where gcp.day = (select max(day) from gold_chain_prices))`;

/** each word of `q` in one of the brand's names, aliases or translations,
 *  in either script (`and (...)` clauses for a query over `brands b`) */
const brandNameMatch = (q: string) => {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
  return sql.join(
    words.map((word) => {
      const variants = searchVariants(word).map((v) => `%${v.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
      return sql`and (${sql.join(
        variants.map(
          (v) => sql`(b.canonical_name ilike ${v} or b.canonical_name_en ilike ${v}
            or exists (select 1 from brand_aliases a where a.brand_id = b.id and a.raw_text ilike ${v})
            or exists (select 1 from brand_translations t where t.brand_id = b.id and t.name ilike ${v}))`,
        ),
        sql` or `,
      )})`;
    }),
    sql` `,
  );
};

/** the companies directory's search: each word (either script) in the
 *  company's name, English name or a translation */
const companyNameMatch = (q: string) => {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
  return sql.join(
    words.map((word) => {
      const variants = searchVariants(word).map((v) => `%${v.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
      return sql`and (${sql.join(
        variants.map(
          (v) => sql`(m.name ilike ${v} or m.name_en ilike ${v}
            or exists (select 1 from manufacturer_translations t where t.manufacturer_id = m.id and t.name ilike ${v}))`,
        ),
        sql` or `,
      )})`;
    }),
    sql` `,
  );
};

/** the brands a company makes or distributes in North Macedonia (own
 *  labels left out), as a subquery of brand ids */
const companyBrandIds = (companyId: string) => sql`(
  select b.id from brands b
  where b.private_label_chain_id is null
    and (b.manufacturer_id = ${companyId}::uuid
         or exists (select 1 from brand_distributors bd
                    where bd.brand_id = b.id and bd.company_id = ${companyId}::uuid and bd.country = 'MK')))`;

const soldAt = (chain?: string) =>
  chain
    ? sql`and exists (select 1 from silver_products_gold_product l
        join silver_products s on s.id = l.silver_product_id
        join chains ch on ch.id = s.chain_id and ch.slug = ${chain}
        where l.gold_product_id = g.id)`
    : sql``;

// which brands the home brand section shows: no chain's own labels on the
// home page; on a chain page that chain's own labels too, or only them
const brandScope = (chain?: string, ownOnly = false) =>
  !chain
    ? sql`and b.private_label_chain_id is null`
    : ownOnly
      ? sql`and b.private_label_chain_id = (select id from chains where slug = ${chain})`
      : sql`and (b.private_label_chain_id is null
          or b.private_label_chain_id = (select id from chains where slug = ${chain}))`;

// "Similar by" (products(), `similar`): `g` is a gold_products row
const SIMILAR_SIZED = sql`g.size_value > 0 and g.size_unit is not null`;
/** price per unit only compares within one unit; sizeless products compare
 *  with sizeless ones on price */
const SIMILAR_UNIT_KEY = sql`case when ${SIMILAR_SIZED} then g.size_unit else '' end`;
/** the brand family (a line brand counts as its maker's) */
const SIMILAR_FAMILY = sql`(select coalesce(br.manufacturer_id, br.id) from brands br where br.id = g.brand_id)`;
/** the product's name without its brand, size and pack */
const SIMILAR_NAME = similarName(sql`g.canonical_name`, sql`(select br.canonical_name from brands br where br.id = g.brand_id)`);
/** how alike the names are when it is the same product (another size, pack or
 *  near variant of one brand), else 0 */
const SIMILAR_SAME = sql`case when ranked.brand_id is not distinct from tgt.t_brand_id
    and similarity(ranked.kin, tgt.t_kin) >= ${SAME_PRODUCT_MIN} then similarity(ranked.kin, tgt.t_kin) else 0 end`;
/** Open Food Facts data through the product's barcodes: best Nutri-Score
 *  grade, lowest NOVA group, least sugar per 100 g/ml (no product has
 *  barcodes that disagree on the first two, 2026-12-04) */
const SIMILAR_NUTRITION = sql`(
  select min(p.nutriscore_grade) filter (where p.nutriscore_grade in ('a', 'b', 'c', 'd', 'e')) as ns,
         min(p.nova_group) filter (where p.nova_group between 1 and 4) as nova,
         min(p.sugars) as sugars
  from gold_product_barcodes gb join product_data p on p.barcode = gb.barcode
  where gb.gold_product_id = g.id)`;

/** each option's filter on `ranked` (cross joined with `tgt`, the product
 *  itself) and its order; a missing value on either side keeps a product out */
const similarBy = (by: TSimilarBy, baseOrder: SQL): { where: SQL; order: SQL } => {
  switch (by) {
    case 'cheaper':
      return {
        where: sql`ranked.unit_key = tgt.t_unit_key and ranked.unit_price < tgt.t_unit_price`,
        order: sql`ranked.unit_price, name, gid`,
      };
    case 'promo':
      return { where: sql`best_cut is not null`, order: baseOrder };
    case 'other_brands':
      return { where: sql`tgt.t_fam is not null and ranked.fam is distinct from tgt.t_fam`, order: baseOrder };
    case 'healthier':
      return { where: sql`ranked.ns < tgt.t_ns`, order: sql`ranked.ns, ${baseOrder}` };
    case 'less_processed':
      return { where: sql`ranked.nova < tgt.t_nova`, order: sql`ranked.nova, ${baseOrder}` };
    case 'less_sugar':
      return { where: sql`ranked.sugars < tgt.t_sugars * 0.9`, order: sql`ranked.sugars, ${baseOrder}` };
    default:
      // the same product first, the closest name leading, then the rest of its subcategory
      return { where: sql`true`, order: sql`${SIMILAR_SAME} desc, ${baseOrder}` };
  }
};

/** a pack line's product (or a pack), with its brand; none when the row has no public product */
type TPackRow = {
  id: string | null;
  name: string | null;
  name_en: string | null;
  image_url: string | null;
  brand_id: string | null;
  brand_name: string | null;
  brand_name_en: string | null;
  brand_logo_url: string | null;
};
const toPackRef = (r: TPackRow): IProductPackRef | undefined =>
  r.id
    ? {
        id: r.id,
        name: r.name!,
        nameEn: r.name_en ?? undefined,
        imageUrl: r.image_url ?? undefined,
        brand: r.brand_id
          ? { id: r.brand_id, name: r.brand_name!, nameEn: r.brand_name_en ?? undefined, logoUrl: r.brand_logo_url ?? undefined }
          : undefined,
      }
    : undefined;

@Injectable()
export class LandingService implements OnApplicationBootstrap {
  private readonly logger = new Logger(LandingService.name);
  private heroSlot: ICacheSlot<ILandingHero> = {};
  private readonly listDatesSlot: ICacheSlot<Map<string, string>> = {};
  private heroChainsSlot: ICacheSlot<ILandingHeroChains> = {};
  private heroBaseSlot: ICacheSlot<IHeroBase> = {};
  private dealsCache?: { at: number; value: IDealLists };
  private brandPageCache = new Map<string, { at: number; value: IBrandPage }>();
  private companyPageCache = new Map<string, { at: number; value: ICompanyPage }>();
  /** the home brand section's ranked brands, per department ('' = all) */
  private brandListSlots = new Map<string, ICacheSlot<ILandingBrandRef[]>>();
  private brandDepartmentsSlot: ICacheSlot<ILandingDepartmentRef[]> = {};
  private chainDirectorySlot: ICacheSlot<IChainDirectory> = {};
  private brandDirectoryDepartmentsSlot: ICacheSlot<ILandingBrandDirectory['departments']> = {};
  private companyDirectoryFacetsSlot: ICacheSlot<Pick<ICompanyDirectory, 'departments' | 'countries'>> = {};
  private brandRowsSlot: ICacheSlot<ILandingBrandRows> = {};
  private productRowSlots = new Map<string, ICacheSlot<ILandingProductRows>>();
  private sitemapCache?: { at: number; value: ISitemapEntries };
  /** product list pages without a search (home, department, chain, brand,
   *  category), keyed by the query; the oldest are dropped past the cap */
  private productSlots = new Map<string, ICacheSlot<ILandingProductsPage>>();
  private collectionTable?: Promise<boolean>;
  private newProductsSlot: ICacheSlot<INewProducts> = {};
  private similarSlots = new Map<string, ICacheSlot<unknown>>();
  /** "Is this a good price?" per product, no answer included */
  private priceChecks = new Map<string, { day: string; at: number; check?: IProductPriceCheck }>();

  constructor(@Inject('DRIZZLE_DB') private readonly db: TDrizzleDB) {}

  /** builds the hero once at start, so the first visitor doesn't wait */
  onApplicationBootstrap() {
    void this.hero().catch((e: unknown) => this.logger.warn(`hero warm-up failed: ${String(e)}`));
    // the /products page's department rows, which take a few seconds
    void this.productRows({}).catch((e: unknown) => this.logger.warn(`product rows warm-up failed: ${String(e)}`));
    void this.brandRows().catch((e: unknown) => this.logger.warn(`brand rows warm-up failed: ${String(e)}`));
    // the home page's All products, which takes seconds to compute
    void this.cachedProducts({ page: 0, pageSize: LANDING_PRODUCTS_WARM_PAGE_SIZE }).catch((e: unknown) =>
      this.logger.warn(`products warm-up failed: ${String(e)}`),
    );
  }

  /** the public list: pages without a search come from a cache (prices
   *  change once a day; the query reads every current store price), a
   *  search always runs */
  cachedProducts(query: TLandingProductsQuery): Promise<ILandingProductsPage> {
    if (query.ids) return this.withDepartments(this.products(query, undefined, undefined, query.ids.split(',')));
    if (query.q?.trim()) return this.products(query);
    const key = JSON.stringify([
      query.departmentId, query.chain, query.brandId, query.companyId, query.categoryId, query.preferDepartmentId, query.sort, query.fresh, query.page, query.pageSize,
      query.collection,
    ]);
    let slot = this.productSlots.get(key);
    if (!slot) {
      slot = {};
      this.productSlots.set(key, slot);
      if (this.productSlots.size > PRODUCT_CACHE_MAX_ENTRIES) {
        const oldest = this.productSlots.keys().next().value;
        if (oldest !== undefined) this.productSlots.delete(oldest);
      }
    }
    return this.cached(slot, () => this.products(query));
  }

  async hero(): Promise<ILandingHero> {
    const hero = await this.cached(this.heroSlot, () => this.buildHero());
    return { ...hero, slides: heroSlideOrder(hero.slides) };
  }

  /** the hero's quick part: tabs, logos, flyers and the all-brands ribbon */
  async heroChains(): Promise<ILandingHeroChains> {
    return this.cached(this.heroChainsSlot, async () => {
      const [base, brands] = await Promise.all([this.heroBase(), this.ribbonBrands()]);
      return { day: base.day, slides: base.slides, brands };
    }).then((chains) => ({ ...chains, slides: heroSlideOrder(chains.slides) }));
  }

  private cached<T>(slot: ICacheSlot<T>, build: () => Promise<T>): Promise<T> {
    if (slot.value !== undefined && Date.now() - (slot.at ?? 0) < HERO_CACHE_MS) return Promise.resolve(slot.value);
    if (!slot.pending) {
      slot.pending = build()
        .then((value) => {
          slot.value = value;
          slot.at = Date.now();
          return value;
        })
        .finally(() => {
          slot.pending = undefined;
        });
    }
    if (slot.value === undefined) return slot.pending;
    // stale: hand out the old value; a failed rebuild is tried again next request
    slot.pending.catch((e: unknown) => this.logger.warn(`cache rebuild failed: ${String(e)}`));
    return Promise.resolve(slot.value);
  }

  /** the deals section's quick filters and how many deals there are */
  async deals(): Promise<ILandingDeals> {
    const lists = await this.dealLists();
    return {
      day: lists.day,
      total: lists.all.length,
      departments: lists.departments.map(({ deals, ...d }) => ({ ...d, total: deals.length })),
    };
  }

  /** one page of deals: every department in turn ("All"), or one */
  async dealsPage(query: TLandingDealsQuery): Promise<ILandingDealsPage> {
    const lists = await this.dealLists();
    const inDepartment = query.departmentId
      ? (lists.departments.find((d) => d.id === query.departmentId)?.deals ?? [])
      : lists.all;
    const deals = query.q ? inDepartment.filter((d) => matchesSearch(query.q!, [d.name, d.nameEn])) : inDepartment;
    const start = query.page * query.pageSize;
    return {
      day: lists.day,
      items: deals.slice(start, start + query.pageSize),
      total: deals.length,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  private async dealLists(): Promise<IDealLists> {
    if (this.dealsCache && Date.now() - this.dealsCache.at < HERO_CACHE_MS) {
      return this.dealsCache.value;
    }
    const value = await this.buildDeals();
    this.dealsCache = { at: Date.now(), value };
    return value;
  }

  /**
   * One page of the compare list: every comparable product on the latest
   * stats day (priced like the deals: silver legacy/checked, compared
   * stores, released gold with an image), each with every chain's price
   * (median over its stores), cheapest first. The database sorts and pages.
   * Unfiltered: products on promotion at any chain first (widely sold, then
   * the deeper cut), then the rest (widely sold, then by name). `q` keeps
   * products whose name has every word (searchFilter), the closest spelling
   * first (searchCloseness). With `chain`:
   * only what that chain sells, at its own price, its promotions first
   * (widely sold, then the deeper cut), then where it's under the market
   * median (biggest saving first), then the rest. `followedBy` (a user id,
   * the watchlist's own route) keeps only that user's followed products,
   * also those with no public page (unreleased or no photo: `unlisted`), as
   * a scanned receipt follows whatever it matched.
   */
  async products(
    query: TLandingProductsQuery,
    followedBy?: string,
    onlyGoldId?: string,
    /** only these products (the /products rows' picks) */
    goldIds?: string[],
    /** the product page's "Similar by" row: the other products in this
     *  product's subcategory, narrowed and ordered by `by` (similarBy()) */
    similar?: { id: string; by: TSimilarBy },
  ): Promise<ILandingProductsPage> {
    const { page, pageSize } = query;
    let department: ILandingProductsPage['department'];
    if (query.departmentId) {
      const [row] = await this.db.execute<{ id: string; name: string; name_en: string; name_sq: string | null }>(
        sql`select c.id, c.name, c.name_en, (select t.name from category_translations t where t.category_id = c.id and t.locale = 'sq') as name_sq
            from categories c where c.id = ${query.departmentId}::uuid and c.parent_id is null`,
      );
      if (!row) throw new NotFoundException('Department not found');
      department = { id: row.id, name: row.name, nameEn: row.name_en, nameSq: row.name_sq ?? undefined };
    }
    let chain: ILandingChainRef | undefined;
    if (query.chain) {
      const [row] = await this.db.execute<{ id: string; slug: string; name: string; logo_url: string | null }>(
        sql`select id, slug, name, logo_url from chains where slug = ${query.chain} and enabled`,
      );
      if (!row) throw new NotFoundException('Chain not found');
      chain = { id: row.id, slug: row.slug, name: row.name, logoUrl: row.logo_url ?? undefined };
    }
    let collectionIds: SQL | undefined;
    // a collection's own kind of product first (New Year packs before the
    // chocolate boxes and wine it also holds), then the usual order
    let collectionLead: SQL | undefined;
    if (query.collection) {
      const collection = COLLECTION_BY_SLUG.get(query.collection);
      if (!collection) throw new NotFoundException('Collection not found');
      collectionIds = collectionGoldIds(collection, await this.hasCollectionCorrections());
      if (collection.lead) collectionLead = collectionLeadOf(collection.lead);
    }
    const day = await this.priceDay();
    if (!day) return { day, department, chain, items: [], total: 0, page, pageSize };
    // "New": the ids, newest first (an empty list is an empty page)
    const fresh = query.fresh ? await this.newProducts() : undefined;
    const freshIds = fresh ? (chain ? (fresh.byChain.get(chain.id) ?? []) : fresh.market) : undefined;
    if (freshIds && !freshIds.length) return { day, department, chain, items: [], total: 0, page, pageSize };
    const freshArray = freshIds ? sql`array[${sql.join(freshIds.map((id) => sql`${id}::uuid`), sql`, `)}]` : undefined;

    const own = chain ? sql`${chain.id}::uuid` : sql`null::uuid`;
    const closeness = searchCloseness(query.q);
    const usualOrder = chain
      ? sql`grp, case when grp = 0 then -n end, sort_key, n desc, name, gid`
      : sql`best_cut is null, n desc, best_cut desc nulls last, name, gid`;
    // a search: the closest spelling first
    const baseOrder = closeness ? sql`closeness desc, ${usualOrder}` : usualOrder;
    // preferDepartmentId: that department's products first, nothing dropped
    const priceOrder =
      query.sort === 'price' ? sql`lo_price asc nulls last, name, gid` : sql`lo_price desc nulls last, name, gid`;
    const sim = similar ? similarBy(similar.by, baseOrder) : undefined;
    const order = sim
      ? sim.order
      : query.sort
        ? priceOrder
        : freshArray
          ? sql`array_position(${freshArray}, gid), name, gid`
          : query.preferDepartmentId
            ? sql`preferred desc, ${baseOrder}`
            : collectionLead
              ? sql`lead desc, ${baseOrder}`
              : baseOrder;
    const rows = await this.db.execute<{
      gid: string;
      name: string;
      name_en: string | null;
      image_url: string;
      listed: boolean;
      n: number;
      m: number | null;
      offers: ICompareOfferRow[];
      total: number;
    }>(sql`
      -- sc: an aside, second-class, short-dated or reduced; its own row, out of every comparison
      with cur as (
        select gcp.chain_id, gcp.gold_product_id as gid, (gcp.second_class or gcp.short_dated or gcp.reduced) as sc,
               gcp.second_class, gcp.short_dated, gcp.best_before, gcp.reduced, gcp.price, gcp.regular,
               gcp.claimed_regular as claimed, gcp.usual, gcp.usual_until,
               gcp.stores as avail, cds.stores as avail_of, gcp.price_low as lo, gcp.price_high as hi, gcp.grade
        from gold_chain_prices gcp
        join chains ch on ch.id = gcp.chain_id and ch.enabled
        left join chain_day_stores cds on cds.day = gcp.day and cds.chain_id = gcp.chain_id
        join gold_products g on g.id = gcp.gold_product_id
          ${followedBy ? sql`` : sql`and g.status = 'released' and g.image_url is not null`}
        ${
          department
            ? sql`join categories c on c.id = g.category_id and coalesce(c.parent_id, c.id) = ${department.id}::uuid`
            : sql``
        }
        where gcp.day = ${day}::date
          ${searchFilter(query.q)}
          ${query.brandId ? sql`and g.brand_id = ${query.brandId}::uuid` : sql``}
          ${query.companyId ? sql`and g.brand_id in ${companyBrandIds(query.companyId)}` : sql``}
          ${query.categoryId ? sql`and g.category_id = ${query.categoryId}::uuid` : sql``}
          ${collectionIds ? sql`and g.id in ${collectionIds}` : sql``}
          ${onlyGoldId ? sql`and g.id = ${onlyGoldId}::uuid` : sql``}
          ${freshArray ? sql`and g.id = any(${freshArray})` : sql``}
          ${similar ? sql`and g.category_id = (select category_id from gold_products where id = ${similar.id}::uuid)` : sql``}
          ${
            goldIds?.length
              ? sql`and g.id in (${sql.join(
                  goldIds.map((id) => sql`${id}::uuid`),
                  sql`, `,
                )})`
              : sql``
          }
          ${
            followedBy
              ? sql`and gcp.gold_product_id in (select gold_product_id from user_product_stats
                                              where user_id = ${followedBy}::uuid and not muted)`
              : sql``
          }),
      marked as (
        select cur.*, u.stores as u_stores, u.stores_30d as u_stores30
        from cur left join unconfirmed_prices u
          on u.day = ${day}::date and u.chain_id = cur.chain_id and u.gold_product_id = cur.gid
            and not cur.short_dated and not cur.reduced),
      prod as (
        select gid, count(distinct chain_id)::int as n,
               case when count(*) filter (where u_stores is null and not sc) >= 2
                     and max(price) filter (where u_stores is null and not sc)
                         <= 3 * min(price) filter (where u_stores is null and not sc)
                    then percentile_cont(0.5) within group (order by price) filter (where u_stores is null and not sc) end as m,
               max(100 * (1 - price / regular)) filter (
                 where regular > price and not sc
                   and 100 * (1 - price / regular) between ${PROMO_DISCOUNT_BAND.min} and ${PROMO_DISCOUNT_BAND.max}
               ) as best_cut,
               coalesce(min(price) filter (where u_stores is null and not sc), min(price)) as lo_price,
               coalesce(max(price) filter (where chain_id = ${own} and not sc), max(price) filter (where chain_id = ${own})) as own_price,
               coalesce(max(regular) filter (where chain_id = ${own} and not sc), max(regular) filter (where chain_id = ${own})) as own_regular,
               coalesce(bool_or(u_stores is not null) filter (where chain_id = ${own} and not sc), true) as own_unconfirmed,
               json_agg(json_build_object('chain_id', chain_id, 'price', price, 'regular', regular,
                                          'stores', u_stores, 'stores_30d', u_stores30, 'second_class', second_class,
                                          'short_dated', short_dated, 'best_before', best_before, 'reduced', reduced,
                                          'avail', avail, 'avail_of', avail_of, 'lo', lo, 'hi', hi, 'grade', grade,
                                          'claimed', claimed, 'usual', usual, 'usual_until', usual_until)
                        order by u_stores is not null or sc, price, regular is null) as offers
        from marked group by gid
        ${chain ? sql`having bool_or(chain_id = ${own})` : sql``}),
      ranked as (
        select prod.*, g.canonical_name as name, g.canonical_name_en as name_en, g.image_url,
               (g.status = 'released' and g.image_url is not null) as listed,
               ${collectionLead ?? sql`false`} as lead,
               ${closeness ?? sql`1`} as closeness,
               ${
                 similar
                   ? sql`${SIMILAR_UNIT_KEY} as unit_key,
                         case when ${SIMILAR_SIZED} then lo_price / (g.size_value * greatest(g.package_size, 1)) else lo_price end as unit_price,
                         ${SIMILAR_FAMILY} as fam, g.brand_id, ${SIMILAR_NAME} as kin, nd.ns, nd.nova, nd.sugars,`
                   : sql``
               }
               ${
                 query.preferDepartmentId
                   ? sql`coalesce((select coalesce(c.parent_id, c.id) = ${query.preferDepartmentId}::uuid
                                   from categories c where c.id = g.category_id), false)`
                   : sql`false`
               } as preferred,
               case when own_regular > own_price
                         and 100 * (1 - own_price / own_regular)
                             between ${PROMO_DISCOUNT_BAND.min} and ${PROMO_DISCOUNT_BAND.max} then 0
                    when m is not null and own_price < m and not own_unconfirmed then 1
                    else 2 end as grp,
               case when own_regular > own_price and 100 * (1 - own_price / own_regular)
                         between ${PROMO_DISCOUNT_BAND.min} and ${PROMO_DISCOUNT_BAND.max}
                      then own_price / own_regular
                    when m is not null and own_price < m and not own_unconfirmed then own_price / m
                    else 0 end as sort_key
        from prod join gold_products g on g.id = prod.gid
        ${similar ? sql`left join lateral ${SIMILAR_NUTRITION} nd on true` : sql``})
      ${
        similar
          ? sql`, tgt as (
              select ${SIMILAR_UNIT_KEY} as t_unit_key,
                     (select r.unit_price from ranked r where r.gid = g.id) as t_unit_price,
                     ${SIMILAR_FAMILY} as t_fam, g.brand_id as t_brand_id, ${SIMILAR_NAME} as t_kin, nd.ns as t_ns, nd.nova as t_nova, nd.sugars as t_sugars
              from gold_products g left join lateral ${SIMILAR_NUTRITION} nd on true
              where g.id = ${similar.id}::uuid)`
          : sql``
      }
      select gid, name, name_en, image_url, listed, n, m, offers, count(*) over ()::int as total
      from ranked
      ${sim ? sql`cross join tgt where ranked.gid <> ${similar!.id}::uuid and ${sim.where}` : sql``}
      order by ${order}
      limit ${pageSize} offset ${page * pageSize}`);

    const chainIds = [...new Set(rows.flatMap((r) => r.offers.map((o) => o.chain_id)))];
    const chains = new Map<string, ILandingChainRef>();
    if (chainIds.length) {
      const chainRows = await this.db.execute<{ id: string; slug: string; name: string; logo_url: string | null }>(
        sql`select id, slug, name, logo_url from chains where id in (${sql.join(
          chainIds.map((id) => sql`${id}::uuid`),
          sql`, `,
        )})`,
      );
      for (const c of chainRows) chains.set(c.id, { id: c.id, slug: c.slug, name: c.name, logoUrl: c.logo_url ?? undefined });
    }
    const items = rows.map((r) => compareProduct(r, chains, chain?.id));
    const ids = items.map((p) => p.goldProductId);
    const [images, brands] = await Promise.all([this.loadImages(ids), this.loadBrands(ids)]);
    attachBrands(attachImages(items, images), brands);
    // a page past the end has no rows to carry the total
    const total = rows.length
      ? Number(rows[0].total)
      : page === 0
        ? 0
        : similar
          ? (await this.products({ ...query, page: 0, pageSize: 1 }, undefined, undefined, undefined, similar)).total
          : await this.countAfterEnd(query);
    return { day, department, chain, items, total, page, pageSize };
  }

  /**
   * New products (products()' `fresh`): per chain, the products whose
   * earliest listing there was first seen in the last NEW_PRODUCT_DAYS days
   * (counted per product, so a renamed listing or a dm misreading of an
   * old product isn't new), and new to the market: no chain listed it
   * earlier. A chain's first NEW_PRODUCT_CHAIN_TRUST_DAYS days in the archive
   * never count (it listed everything then). Newest first; cached like the
   * hero (the query reads every listing's first day, ~1.5 s).
   */
  private newProducts(): Promise<INewProducts> {
    return this.cached(this.newProductsSlot, async () => {
      const rows = await this.db.execute<{ chain_id: string; gid: string; ok: boolean; market: boolean }>(sql`
        with trusted as (
          select chain_id, min(first_seen) + ${NEW_PRODUCT_CHAIN_TRUST_DAYS}::int as since from raw_products group by chain_id),
        cg as (
          select r.chain_id, m.gold_product_id as gid, min(r.first_seen) as fs
          from raw_products r join silver_products_gold_product m on m.silver_product_id = r.silver_product_id
          where not r.short_dated and not r.reduced
          group by 1, 2),
        w as (
          select cg.chain_id, cg.gid, cg.fs, cg.fs >= t.since as ok,
                 min(cg.fs) over (partition by cg.gid) as market_fs,
                 bool_and(cg.fs >= t.since) over (partition by cg.gid) as market_ok
          from cg join trusted t on t.chain_id = cg.chain_id)
        select chain_id, gid, ok, (fs = market_fs and market_ok) as market
        from w where fs >= current_date - ${NEW_PRODUCT_DAYS}::int
        order by fs desc, gid`);
      return newProductLists(Array.from(rows));
    });
  }

  /** the product page's "Similar by" row: one option, one page (cached
   *  like the public list: prices change once a day) */
  similarProducts(id: string, query: TLandingSimilarQuery): Promise<ILandingProductsPage> {
    const key = JSON.stringify(['list', id, query.by, query.page, query.pageSize]);
    return this.cached(this.similarSlot(key), () =>
      this.products({ page: query.page, pageSize: query.pageSize }, undefined, undefined, undefined, { id, by: query.by }),
    ) as Promise<ILandingProductsPage>;
  }

  /** how many products each "Similar by" option finds today (the chips) */
  similarOptions(id: string): Promise<IProductSimilarOptions> {
    return this.cached(this.similarSlot(JSON.stringify(['options', id])), async () => {
      const totals = await Promise.all(
        SIMILAR_BY.map((by) =>
          this.products({ page: 0, pageSize: 1 }, undefined, undefined, undefined, { id, by }).then((p) => p.total),
        ),
      );
      return { counts: Object.fromEntries(SIMILAR_BY.map((by, i) => [by, totals[i]])) as Record<TSimilarBy, number> };
    }) as Promise<IProductSimilarOptions>;
  }

  private similarSlot(key: string): ICacheSlot<unknown> {
    let slot = this.similarSlots.get(key);
    if (!slot) {
      slot = {};
      this.similarSlots.set(key, slot);
      if (this.similarSlots.size > PRODUCT_CACHE_MAX_ENTRIES) {
        const oldest = this.similarSlots.keys().next().value;
        if (oldest !== undefined) this.similarSlots.delete(oldest);
      }
    }
    return slot;
  }

  /** each product's department (the category's parent, or the category
   *  itself when it is a main one) and whether it's sold by weight: the
   *  shopping list's groups and quantities */
  private async withDepartments(pending: Promise<ILandingProductsPage>): Promise<ILandingProductsPage> {
    const page = await pending;
    if (page.items.length === 0) return page;
    const rows = await this.db.execute<{ gid: string; id: string; name: string; name_en: string | null; name_sq: string | null; by_weight: boolean }>(sql`
      select g.id as gid, g.sold_by_weight as by_weight, d.id, d.name, d.name_en, t.name as name_sq
      from gold_products g
      join categories c on c.id = g.category_id
      join categories d on d.id = coalesce(c.parent_id, c.id)
      left join category_translations t on t.category_id = d.id and t.locale = 'sq'
      where g.id in (${sql.join(page.items.map((p) => sql`${p.goldProductId}::uuid`), sql`, `)})`);
    const byGold = new Map(
      Array.from(rows).map((r) => [r.gid, { id: r.id, name: r.name, nameEn: r.name_en ?? undefined, nameSq: r.name_sq ?? undefined }]),
    );
    const byWeight = new Set(Array.from(rows).filter((r) => r.by_weight).map((r) => r.gid));
    return {
      ...page,
      items: page.items.map((p) => ({
        ...p,
        department: byGold.get(p.goldProductId),
        ...(byWeight.has(p.goldProductId) ? { byWeight: true } : {}),
      })),
    };
  }

  /** the total for a page past the end: page 0 of the same filter */
  /** the newest day gold_chain_prices holds (chain_stats.py writes it with
   *  that day's chain_department_stats; reading its own latest day keeps the
   *  prices showing if a stats run ever lands without it) */
  private async priceDay(): Promise<string | undefined> {
    const [row] = await this.db.execute<{ day: string | null }>(
      sql`select max(day)::text as day from gold_chain_prices`,
    );
    return row?.day ?? undefined;
  }

  /** collection_products (migration 0106) exists: until it's applied the
   *  collections show their rules' products only. */
  hasCollectionCorrections(): Promise<boolean> {
    this.collectionTable ??= this.db
      .execute<{ ok: boolean }>(sql`select to_regclass('public.collection_products') is not null as ok`)
      .then(([row]) => {
        // asked again until it exists, so applying 0106 needs no restart
        if (!row?.ok) this.collectionTable = undefined;
        return Boolean(row?.ok);
      })
      .catch((e: unknown) => {
        this.collectionTable = undefined;
        throw e;
      });
    return this.collectionTable;
  }

  /** drops the cached pages of one collection's products (an admin correction) */
  forgetCollection(slug: string): void {
    for (const key of this.productSlots.keys()) {
      if (key.endsWith(`,${JSON.stringify(slug)}]`)) this.productSlots.delete(key);
    }
  }

  private async countAfterEnd(query: TLandingProductsQuery): Promise<number> {
    return (await this.products({ ...query, page: 0, pageSize: 1 })).total;
  }

  /** each product's own brand (without one, its subcategory), and for a set or pack the brands of its linked parts (the product
   *  page's rule: a part counts once released with a photo; contents order, each brand once) */
  private async loadBrands(
    goldIds: string[],
  ): Promise<IProductBrands> {
    const own = new Map<string, ILandingBrandRef>();
    const parts = new Map<string, ILandingBrandRef[]>();
    const counts = new Map<string, number>();
    const categories = new Map<string, ILandingCategoryRef>();
    if (!goldIds.length) return { own, parts, counts, categories };
    const ids = sql.join(
      [...new Set(goldIds)].map((id) => sql`${id}::uuid`),
      sql`, `,
    );
    type TBrandRow = { gid: string; id: string; name: string; name_en: string | null; logo_url: string | null };
    const toRef = (r: TBrandRow): ILandingBrandRef => ({
      id: r.id,
      name: r.name,
      nameEn: r.name_en ?? undefined,
      logoUrl: r.logo_url ?? undefined,
    });
    const [rows, partRows, categoryRows] = await Promise.all([
      this.db.execute<TBrandRow>(sql`
        select g.id as gid, b.id, b.canonical_name as name, b.canonical_name_en as name_en, b.logo_url
        from gold_products g join brands b on b.id = g.brand_id
        where g.id in (${ids})`),
      // Keep every line for the item count, even when the brand or product is unavailable.
      this.db.execute<{ gid: string; quantity: number; id: string | null; name: string | null; name_en: string | null; logo_url: string | null }>(sql`
        select i.pack_gold_product_id as gid, i.quantity, b.id, b.canonical_name as name, b.canonical_name_en as name_en, b.logo_url
        from gold_pack_items i
        left join gold_products p on p.id = i.item_gold_product_id and p.status = 'released' and p.image_url is not null
        left join brands b on b.id = p.brand_id
        where i.pack_gold_product_id in (${ids})
        order by i.pack_gold_product_id, i.position, i.created_at`),
      this.db.execute<{
        gid: string;
        id: string;
        name: string;
        name_en: string | null;
        name_sq: string | null;
        dep_id: string;
        dep_name: string;
        dep_name_en: string | null;
        dep_name_sq: string | null;
      }>(sql`
        select g.id as gid, c.id, c.name, c.name_en, ct.name as name_sq,
               d.id as dep_id, d.name as dep_name, d.name_en as dep_name_en, dt.name as dep_name_sq
        from gold_products g
        join categories c on c.id = g.category_id
        join categories d on d.id = c.parent_id
        left join category_translations ct on ct.category_id = c.id and ct.locale = 'sq'
        left join category_translations dt on dt.category_id = d.id and dt.locale = 'sq'
        where g.brand_id is null and g.id in (${ids})`),
    ]);
    for (const r of categoryRows) {
      categories.set(r.gid, {
        id: r.id,
        name: r.name,
        nameEn: r.name_en ?? undefined,
        nameSq: r.name_sq ?? undefined,
        department: { id: r.dep_id, name: r.dep_name, nameEn: r.dep_name_en ?? undefined, nameSq: r.dep_name_sq ?? undefined },
      });
    }
    for (const r of rows) own.set(r.gid, toRef(r));
    for (const r of partRows) {
      counts.set(r.gid, (counts.get(r.gid) ?? 0) + r.quantity);
      if (!r.id || !r.name) continue;
      const list = parts.get(r.gid) ?? [];
      if (!list.some((b) => b.id === r.id)) list.push(toRef({ ...r, id: r.id, name: r.name }));
      parts.set(r.gid, list);
    }
    return { own, parts, counts, categories };
  }

  /** gold_product_images for these products, in display order */
  private async loadImages(goldIds: string[]): Promise<Map<string, string[]>> {
    const out = new Map<string, string[]>();
    for (const [gid, list] of await this.loadImageRows(goldIds)) out.set(gid, list.map((r) => r.url));
    return out;
  }

  /** the same images with what each one shows (`shows`, only once a review
   *  or the uploader confirmed it; else null), for the product page's alt texts */
  private async loadImageRows(goldIds: string[]): Promise<Map<string, { url: string; shows: string | null }[]>> {
    const out = new Map<string, { url: string; shows: string | null }[]>();
    if (!goldIds.length) return out;
    const rows = await this.db.execute<{ gid: string; url: string; shows: string | null }>(sql`
      select gold_product_id as gid, url, case when shows_reviewed then shows end as shows from gold_product_images
      where gold_product_id in (${sql.join(
        [...new Set(goldIds)].map((id) => sql`${id}::uuid`),
        sql`, `,
      )})
      order by gold_product_id, position, created_at`);
    for (const r of rows) {
      const list = out.get(r.gid) ?? [];
      list.push({ url: r.url, shows: r.shows });
      out.set(r.gid, list);
    }
    return out;
  }

  /**
   * Promoted products across the enabled chains on the latest stats day,
   * priced like the hero (silver legacy/checked, compared stores, released
   * gold with an image, discount within PROMO_DISCOUNT_BAND). A product is a
   * deal when its cheapest chain that day has it on promotion (a promotion
   * another chain undercuts isn't one); per highlight department, widely
   * sold first, then the deeper discount. Each deal carries its cheapest
   * OFFERS_PER_DEAL chains and its gallery.
   */
  private async buildDeals(): Promise<IDealLists> {
    const day = await this.priceDay();
    if (!day) return { all: [], every: [], departments: [] };
    const departments = sql.join(
      HIGHLIGHT_DEPARTMENTS_EN.map((d) => sql`${d}`),
      sql`, `,
    );
    const rows = await this.db.execute<{
      dept: string;
      dept_name: string;
      dept_name_en: string;
      dept_name_sq: string | null;
      gid: string;
      name: string;
      name_en: string | null;
      image_url: string;
      price: number;
      regular: number;
      n: number;
      chain_id: string;
      chain_slug: string;
      chain_name: string;
      chain_logo: string | null;
    }>(sql`
      with cur as (
        select gcp.chain_id, gcp.gold_product_id as gid, d.id as dept, gcp.price, gcp.regular
        from gold_chain_prices gcp
        join chains ch on ch.id = gcp.chain_id and ch.enabled
        join gold_products g on g.id = gcp.gold_product_id and g.status = 'released' and g.image_url is not null
        join categories c on c.id = g.category_id
        join categories d on d.id = coalesce(c.parent_id, c.id) and d.name_en in (${departments})
        where gcp.day = ${day}::date and not gcp.second_class and not gcp.short_dated and not gcp.reduced
          and not exists (select 1 from unconfirmed_prices u where u.day = ${day}::date
                            and u.chain_id = gcp.chain_id and u.gold_product_id = gcp.gold_product_id)),
      sold as (select gid, count(*) as n from cur group by 1),
      cheapest as (
        select distinct on (cur.gid) cur.*, sold.n
        from cur join sold using (gid)
        order by cur.gid, cur.price, cur.regular is null, cur.regular desc, cur.chain_id),
      best as (
        select * from cheapest
        where regular is not null
          and 100 * (1 - price / regular) between ${PROMO_DISCOUNT_BAND.min} and ${PROMO_DISCOUNT_BAND.max}),
      ranked as (
        select best.*, row_number() over (partition by dept order by n desc, 1 - price / regular desc) as rn
        from best)
      select ranked.dept, d.name as dept_name, d.name_en as dept_name_en,
             (select t.name from category_translations t where t.category_id = d.id and t.locale = 'sq') as dept_name_sq, ranked.gid,
             g.canonical_name as name, g.canonical_name_en as name_en, g.image_url,
             ranked.price, ranked.regular, ranked.n,
             ch.id as chain_id, ch.slug as chain_slug, ch.name as chain_name, ch.logo_url as chain_logo
      from ranked
      join categories d on d.id = ranked.dept
      join gold_products g on g.id = ranked.gid
      join chains ch on ch.id = ranked.chain_id
      order by ranked.dept, rn`);

    const offerRows = rows.length
      ? await this.db.execute<{
          gid: string;
          price: number;
          regular: number | null;
          chain_id: string;
          chain_slug: string;
          chain_name: string;
          chain_logo: string | null;
          avail: number | null;
          avail_of: number | null;
          lo: number | null;
          hi: number | null;
          claimed: number | null;
          usual: number | null;
          usual_until: string | null;
        }>(sql`
          with cur as (
            select gcp.chain_id, gcp.gold_product_id as gid, gcp.price, gcp.regular,
                   gcp.stores as avail, cds.stores as avail_of, gcp.price_low as lo, gcp.price_high as hi,
                   gcp.claimed_regular as claimed, gcp.usual, gcp.usual_until::text as usual_until
            from gold_chain_prices gcp
            join chains ch on ch.id = gcp.chain_id and ch.enabled
            left join chain_day_stores cds on cds.day = gcp.day and cds.chain_id = gcp.chain_id
            where gcp.gold_product_id in (${sql.join(
              [...new Set(rows.map((r) => r.gid))].map((id) => sql`${id}::uuid`),
              sql`, `,
            )})
              and gcp.day = ${day}::date and not gcp.second_class and not gcp.short_dated and not gcp.reduced
              and not exists (select 1 from unconfirmed_prices u where u.day = ${day}::date
                                and u.chain_id = gcp.chain_id and u.gold_product_id = gcp.gold_product_id)),
          ranked as (
            select cur.*, row_number() over (partition by gid order by price, regular is null) as rn from cur)
          select ranked.gid, ranked.price, ranked.regular, ch.id as chain_id, ch.slug as chain_slug,
                 ch.name as chain_name, ch.logo_url as chain_logo, ranked.avail, ranked.avail_of, ranked.lo, ranked.hi,
                 ranked.claimed, ranked.usual, ranked.usual_until
          from ranked join chains ch on ch.id = ranked.chain_id
          where rn <= ${OFFERS_PER_DEAL}
          order by ranked.gid, rn`)
      : [];
    const offers = new Map<string, ILandingOffer[]>();
    for (const o of offerRows) {
      const list = offers.get(o.gid) ?? [];
      list.push(
        withPriceRange(
          withAvailability(
            withDiscountCheck(
              toOffer(
                { id: o.chain_id, slug: o.chain_slug, name: o.chain_name, logoUrl: o.chain_logo ?? undefined },
                Number(o.price),
                o.regular === null ? null : Number(o.regular),
              ),
              o,
            ),
            o.avail,
            o.avail_of,
          ),
          o.lo,
          o.hi,
        ),
      );
      offers.set(o.gid, list);
    }
    const dealIds = rows.map((r) => r.gid);
    const [images, brands] = await Promise.all([this.loadImages(dealIds), this.loadBrands(dealIds)]);

    const byDept = new Map<string, IDealDepartment>();
    for (const r of rows) {
      const dept = byDept.get(r.dept) ?? {
        id: r.dept,
        name: r.dept_name,
        nameEn: r.dept_name_en,
        nameSq: r.dept_name_sq ?? undefined,
        deals: [],
      };
      byDept.set(r.dept, dept);
      const price = Number(r.price);
      const regularPrice = Number(r.regular);
      const deal: TLandingDeal = {
        goldProductId: r.gid,
        name: r.name,
        nameEn: r.name_en ?? undefined,
        imageUrl: r.image_url,
        imageUrls: [],
        price,
        regularPrice,
        discountPct: Math.round(100 * (1 - price / regularPrice)),
        chain: { id: r.chain_id, slug: r.chain_slug, name: r.chain_name, logoUrl: r.chain_logo ?? undefined },
        chainsSelling: Number(r.n),
        offers: [],
      };
      deal.offers = dealChainFirst(deal, offers.get(r.gid) ?? []);
      attachBrands(attachImages([deal], images), brands);
      dept.deals.push(deal);
    }
    const order = (nameEn: string) => (HIGHLIGHT_DEPARTMENTS_EN as readonly string[]).indexOf(nameEn);
    const list = [...byDept.values()]
      .filter((d) => d.deals.length >= MIN_DEALS_FOR_FILTER)
      .sort((a, b) => order(a.nameEn) - order(b.nameEn));
    return {
      day,
      all: interleaveDeals(
        list.map((d) => d.deals),
        Infinity,
      ),
      every: [...byDept.values()].flatMap((d) => d.deals),
      departments: list,
    };
  }

  /** chains in tab order with their flyers: cheap queries only. The big
   *  chains in HERO_CHAIN_SLUGS order, then the rest by size; a chain with
   *  no stats that day and no flyers gets no slide. */
  private async heroBase(): Promise<IHeroBase> {
    return this.cached(this.heroBaseSlot, async () => {
      const chains = await this.db.execute<{
        id: string;
        slug: string;
        name: string;
        logo_url: string | null;
        website_url: string | null;
        hero_position: number | null;
        brand_color: string | null;
        store_count: number;
      }>(sql`
        select c.id, c.slug, c.name, c.logo_url, c.website_url, c.hero_position, c.brand_color,
               (select count(*)::int from stores s where s.chain_id = c.id
                  and not s.excluded_from_comparison and not s.locator_only) as store_count
        from chains c where c.enabled`);
      const heroIds = new Set(
        chains.filter((c) => c.hero_position || (HERO_CHAIN_SLUGS as readonly string[]).includes(c.slug)).map((c) => c.id),
      );
      const [dayRow] = await this.db.execute<{ day: string | null }>(
        sql`select max(day)::text as day from chain_department_stats`,
      );
      const day = dayRow?.day ?? undefined;
      const sizes = day
        ? await this.db.execute<{ chain_id: string; products: number }>(sql`
            select chain_id, sum(products)::int as products from chain_department_stats
            where day = ${day} group by 1`)
        : [];
      const size = new Map(sizes.map((r) => [r.chain_id, Number(r.products)]));

      const flyers = await this.db.execute<{
        id: string;
        chain_id: string;
        title: string | null;
        viewer_url: string;
        pdf_url: string | null;
        cover_url: string | null;
        valid_from: string | null;
        valid_to: string | null;
      }>(sql`
        -- the flyers seen in the chain's latest fetch that haven't expired;
        -- one whose files fetch_flyers.py deleted (replaced) has neither URL
        select f.id, f.chain_id, f.title, f.viewer_url, f.pdf_url, f.cover_url,
               f.valid_from::text as valid_from, f.valid_to::text as valid_to
        from chain_flyers f join chains ch on ch.id = f.chain_id and ch.enabled
        where f.last_seen = (select max(l.last_seen) from chain_flyers l where l.chain_id = f.chain_id)
          and (f.valid_to is null or f.valid_to >= current_date)
          and (f.pdf_url is not null or f.cover_url is not null)
        order by f.chain_id, f.position, f.first_seen desc`);
      const flyersByChain = new Map<string, IChainFlyer[]>();
      for (const f of flyers) {
        const list = flyersByChain.get(f.chain_id) ?? [];
        flyersByChain.set(f.chain_id, list);
        list.push({
          id: f.id,
          title: f.title ?? undefined,
          viewerUrl: f.viewer_url,
          pdfUrl: f.pdf_url ?? undefined,
          coverUrl: f.cover_url ?? undefined,
          validFrom: isoDate(f.valid_from),
          validTo: isoDate(f.valid_to),
        });
      }

      // paid places 1-3 first, then the built-in order
      const heroOrder = (c: { slug: string; hero_position: number | null }) => {
        if (c.hero_position) return c.hero_position - 4;
        const i = (HERO_CHAIN_SLUGS as readonly string[]).indexOf(c.slug);
        return i === -1 ? HERO_CHAIN_SLUGS.length : i;
      };
      const slides = [...chains]
        .filter((c) => c.hero_position || heroIds.has(c.id) || size.get(c.id) || flyersByChain.has(c.id))
        .sort((a, b) => heroOrder(a) - heroOrder(b) || (size.get(b.id) ?? 0) - (size.get(a.id) ?? 0))
        .map((c) => ({
          chain: {
            id: c.id,
            slug: c.slug,
            name: c.name,
            logoUrl: c.logo_url ?? undefined,
            websiteUrl: c.website_url ?? undefined,
            brandColor: c.brand_color ?? undefined,
            heroPosition: c.hero_position ?? undefined,
            storeCount: c.store_count || undefined,
            productCount: size.get(c.id) || undefined,
          },
          flyers: flyersByChain.get(c.id) ?? [],
        }));
      return { day, slides, heroIds };
    });
  }

  private async buildHero(): Promise<ILandingHero> {
    const { day, slides, heroIds } = await this.heroBase();
    const stats = day
      ? await this.db.execute<{
          chain_id: string;
          department_id: string;
          name: string;
          name_en: string;
          name_sq: string | null;
          products: number;
          promos: number;
          products_compared: number;
          price_index: string | null;
        }>(sql`
          select s.chain_id, s.department_id, d.name, d.name_en,
                 (select t.name from category_translations t where t.category_id = d.id and t.locale = 'sq') as name_sq, s.products, s.promos,
                 s.products_compared, s.price_index
          from chain_department_stats s
          join chains ch on ch.id = s.chain_id and ch.enabled
          join categories d on d.id = s.department_id
          where s.day = ${day}`)
      : [];
    const priceDay = day ? await this.priceDay() : undefined;
    const [products, chainBrands, brands, moves] = await Promise.all([
      priceDay ? this.departmentProducts(priceDay) : Promise.resolve(new Map<string, IDepartmentProducts>()),
      this.chainBrands(),
      this.ribbonBrands(),
      this.priceMoves(),
    ]);
    const statRows = [...stats].map(
        (r): IDepartmentStatRow => ({
          chainId: r.chain_id,
          departmentId: r.department_id,
          departmentName: r.name,
          departmentNameEn: r.name_en,
          departmentNameSq: r.name_sq ?? undefined,
          products: Number(r.products),
          promos: Number(r.promos),
          productsCompared: Number(r.products_compared),
          priceIndex: r.price_index === null ? null : Number(r.price_index),
        }),
      );
    const highlights = pickHighlights(statRows, products, heroIds);
    const levels = priceLevels(statRows, PRICE_LEVEL_MIN_COMPARED);
    return {
      day,
      slides: slides.map(
        (s): ILandingSlide => ({
          ...s,
          highlights: highlights.get(s.chain.id) ?? [],
          brands: chainBrands.get(s.chain.id) ?? [],
          priceLevel: levels.get(s.chain.id),
          priceMoves: moves.get(s.chain.id),
        }),
      ),
      brands,
    };
  }

  /** per chain, its shelf prices that moved between the oldest and the newest
   *  of its kept gold_chain_prices days (a week): the regular price where on
   *  promotion (promotions are the deals section's), released gold, first
   *  class only. Each chain on its own days, so a chain that arrives late
   *  isn't compared with a missing day. */
  private async priceMoves(): Promise<Map<string, ILandingPriceMoves>> {
    const rows = await this.db.execute<{
      chain_id: string;
      since: string;
      day: string;
      dept: string;
      name: string;
      name_en: string;
      name_sq: string | null;
      compared: number;
      down: number;
      up: number;
    }>(sql`
      with span as (
        select chain_id, min(day) as d0, max(day) as d1 from gold_chain_prices group by chain_id
      ),
      p as (
        select s.chain_id, s.d0, s.d1, coalesce(c.parent_id, c.id) as dept,
               coalesce(b.regular, b.price) as new_price, coalesce(a.regular, a.price) as old_price
        from span s
        join chains ch on ch.id = s.chain_id and ch.enabled
        join gold_chain_prices a on a.chain_id = s.chain_id and a.day = s.d0 and not a.second_class and not a.short_dated and not a.reduced
        join gold_chain_prices b on b.chain_id = s.chain_id and b.day = s.d1 and not b.second_class and not b.short_dated and not b.reduced
          and b.gold_product_id = a.gold_product_id
        join gold_products g on g.id = a.gold_product_id and g.status = 'released'
        join categories c on c.id = g.category_id
        where s.d1 > s.d0
      )
      select p.chain_id, p.d0::text as since, p.d1::text as day, p.dept, d.name, d.name_en,
             (select t.name from category_translations t where t.category_id = d.id and t.locale = 'sq') as name_sq,
             count(*)::int as compared,
             (count(*) filter (where new_price < old_price * (1 - ${PRICE_MOVE_MIN_SHARE}::float8)))::int as down,
             (count(*) filter (where new_price > old_price * (1 + ${PRICE_MOVE_MIN_SHARE}::float8)))::int as up
      from p join categories d on d.id = p.dept
      group by p.chain_id, p.d0, p.d1, p.dept, d.id`);
    return priceMovesByChain(
      rows.map((r) => ({
        chainId: r.chain_id,
        since: r.since,
        day: r.day,
        departmentId: r.dept,
        name: r.name,
        nameEn: r.name_en,
        nameSq: r.name_sq ?? undefined,
        compared: Number(r.compared),
        down: Number(r.down),
        up: Number(r.up),
      })),
      PRICE_MOVES_MIN_COMPARED,
    );
  }

  /** the brands with the most released gold (with an image), with a logo and
   *  not a chain's own label: the all-brands ribbon */
  private async ribbonBrands(): Promise<ILandingBrandRef[]> {
    const rows = await this.db.execute<{ id: string; name: string; name_en: string | null; logo_url: string }>(sql`
      select b.id, b.canonical_name as name, b.canonical_name_en as name_en, b.logo_url
      from brands b
      join gold_products g on g.brand_id = b.id and g.status = 'released' and g.image_url is not null
      where b.logo_url is not null and b.private_label_chain_id is null
      group by b.id
      order by count(*) desc, b.canonical_name
      limit ${HERO_BRANDS}`);
    return rows.map((r) => ({ id: r.id, name: r.name, nameEn: r.name_en ?? undefined, logoUrl: r.logo_url }));
  }

  /** the home brand section: a page of the brands with a logo with the most
   *  released products with an image, optionally counting one department
   *  only, plus the departments to filter by. Own labels only on their own
   *  chain's page (beside the others, or alone with `ownOnly`). The lists
   *  are cached like the hero. */
  async brandsPage(query: TLandingBrandsQuery): Promise<ILandingBrandsPage> {
    const { page, pageSize } = query;
    const ownOnly = Boolean(query.chain && query.ownOnly);
    if (query.q) {
      const [found, departments] = await Promise.all([
        this.searchBrands(query.q, query.departmentId, page, pageSize, query.chain, ownOnly),
        this.cached(this.brandDepartmentsSlot, () => this.sectionDepartments()),
      ]);
      const ownBrandCount = query.chain ? (await this.rankedBrands(undefined, query.chain, true)).length : undefined;
      return { ...found, page, pageSize, departments, ownBrandCount };
    }
    const [ranked, departments, own] = await Promise.all([
      this.rankedBrands(query.departmentId, query.chain, ownOnly),
      this.cached(this.brandDepartmentsSlot, () => this.sectionDepartments()),
      query.chain ? this.rankedBrands(undefined, query.chain, true) : undefined,
    ]);
    return {
      items: ranked.slice(page * pageSize, (page + 1) * pageSize),
      total: ranked.length,
      page,
      pageSize,
      departments,
      ownBrandCount: own?.length,
    };
  }

  /** sectionBrands, cached per department, chain and own-only */
  private rankedBrands(departmentId?: string, chain?: string, ownOnly = false): Promise<ILandingBrandRef[]> {
    const key = `${departmentId ?? ''}|${chain ?? ''}|${ownOnly ? 'own' : ''}`;
    let slot = this.brandListSlots.get(key);
    if (!slot) {
      slot = {};
      this.brandListSlots.set(key, slot);
    }
    return this.cached(slot, () => this.sectionBrands(departmentId, chain, ownOnly));
  }

  private async sectionBrands(departmentId?: string, chain?: string, ownOnly = false): Promise<ILandingBrandRef[]> {
    const rows = await this.db.execute<{ id: string; name: string; name_en: string | null; logo_url: string }>(sql`
      select b.id, b.canonical_name as name, b.canonical_name_en as name_en, b.logo_url
      from brands b
      join gold_products g on g.brand_id = b.id and g.status = 'released' and g.image_url is not null
      ${departmentId ? sql`join categories c on c.id = g.category_id and coalesce(c.parent_id, c.id) = ${departmentId}::uuid` : sql``}
      where b.logo_url is not null ${brandScope(chain, ownOnly)} ${soldAt(chain)}
      group by b.id
      order by count(*) desc, b.canonical_name
      limit ${SECTION_BRANDS}`);
    return rows.map((r) => ({ id: r.id, name: r.name, nameEn: r.name_en ?? undefined, logoUrl: r.logo_url }));
  }

  /** the /brands page: every brand with a released product with an image
   *  (own labels and logo-less brands too), most products first, optionally
   *  each word of `q` in one of its names, aliases or translations; paged in
   *  SQL, not cached */
  async brandDirectory(query: TLandingBrandDirectoryQuery): Promise<ILandingBrandDirectory> {
    const { page, pageSize } = query;
    const rows = await this.db.execute<{
      id: string;
      name: string;
      name_en: string | null;
      logo_url: string | null;
      product_count: number;
      total: number;
    }>(sql`
      select b.id, b.canonical_name as name, b.canonical_name_en as name_en, b.logo_url,
             (count(*) filter (where ${PRICED_ON_LATEST_DAY}))::int as product_count, count(*) over ()::int as total
      from brands b
      join gold_products g on g.brand_id = b.id and g.status = 'released' and g.image_url is not null
      ${inDepartment(query.departmentId)}
      where true ${query.q ? brandNameMatch(query.q) : sql``}
      group by b.id
      order by product_count desc, b.canonical_name
      limit ${pageSize} offset ${page * pageSize}`);
    // past the last page the window count is gone: ask for the first row's
    const total = rows[0]?.total ?? (page > 0 ? (await this.brandDirectory({ ...query, page: 0, pageSize: 1 })).total : 0);
    const [details, departments] = await Promise.all([
      this.brandDirectoryDetails(
        rows.map((r) => r.id),
        query.departmentId,
      ),
      this.cached(this.brandDirectoryDepartmentsSlot, () => this.brandDirectoryDepartments()),
    ]);
    return {
      items: rows.map((r) => ({
        id: r.id,
        name: r.name,
        nameEn: r.name_en ?? undefined,
        logoUrl: r.logo_url ?? undefined,
        productCount: r.product_count,
        chainCount: details.get(r.id)?.chainCount ?? 0,
        manufacturer: details.get(r.id)?.manufacturer,
        products: details.get(r.id)?.products ?? [],
      })),
      total,
      page,
      pageSize,
      departments,
    };
  }

  /** the /brands "By category" view: every department with brands (the
   *  chips' order) as a row of its BRAND_ROW_SIZE brands with the most
   *  products there, each a directory page; cached like the chips (a cold
   *  build runs BRAND_ROWS_PARALLEL departments at a time) */
  async brandRows(): Promise<ILandingBrandRows> {
    return this.cached(this.brandRowsSlot, async () => {
      const departments = await this.cached(this.brandDirectoryDepartmentsSlot, () => this.brandDirectoryDepartments());
      const rows: ILandingBrandRows['rows'] = [];
      for (let i = 0; i < departments.length; i += BRAND_ROWS_PARALLEL) {
        const batch = departments.slice(i, i + BRAND_ROWS_PARALLEL);
        const pages = await Promise.all(batch.map((d) => this.brandDirectory({ departmentId: d.id, page: 0, pageSize: BRAND_ROW_SIZE })));
        batch.forEach((d, j) => {
          if (!pages[j].items.length) return;
          rows.push({ category: { id: d.id, name: d.name, nameEn: d.nameEn, nameSq: d.nameSq }, total: pages[j].total, items: pages[j].items });
        });
      }
      return { rows };
    });
  }

  /** the /brands chips: every department with a released product with an
   *  image, with how many brands have one there; highlight departments
   *  first, then the most brands */
  private async brandDirectoryDepartments(): Promise<ILandingBrandDirectory['departments']> {
    const rows = await this.db.execute<{ id: string; name: string; name_en: string | null; name_sq: string | null; brands: number }>(sql`
      select d.id, d.name, d.name_en,
             (select t.name from category_translations t where t.category_id = d.id and t.locale = 'sq') as name_sq,
             count(distinct g.brand_id)::int as brands
      from gold_products g
      join categories c on c.id = g.category_id
      join categories d on d.id = coalesce(c.parent_id, c.id)
      where g.status = 'released' and g.image_url is not null and g.brand_id is not null
      group by d.id
      order by brands desc, d.name`);
    // the /products page's order: the highlight departments first, then the most brands
    const rank = (nameEn: string | null) => {
      const i = (HIGHLIGHT_DEPARTMENTS_EN as readonly string[]).indexOf(nameEn ?? '');
      return i < 0 ? Infinity : i;
    };
    return rows
      .sort((a, b) => rank(a.name_en) - rank(b.name_en) || b.brands - a.brands)
      .map((r) => ({ id: r.id, name: r.name, nameEn: r.name_en ?? undefined, nameSq: r.name_sq ?? undefined, brandCount: r.brands }));
  }

  /** for the /brands cards: each brand's maker, how many chains priced it
   *  on the price day, and BRAND_DIRECTORY_PRODUCTS of its products (most
   *  widely sold first) with their lowest first-class price */
  private async brandDirectoryDetails(brandIds: string[], departmentId?: string): Promise<
    Map<string, { chainCount: number; manufacturer?: { name: string; nameEn?: string }; products: IBrandDirectoryProduct[] }>
  > {
    const out = new Map<string, { chainCount: number; manufacturer?: { name: string; nameEn?: string }; products: IBrandDirectoryProduct[] }>();
    if (!brandIds.length) return out;
    const day = (await this.priceDay()) ?? null;
    const ids = sql.join(
      brandIds.map((id) => sql`${id}::uuid`),
      sql`, `,
    );
    const [makers, picks] = await Promise.all([
      this.db.execute<{ id: string; name: string | null; name_en: string | null; chains: number }>(sql`
        select b.id, m.name, m.name_en,
               (select count(distinct gcp.chain_id)::int from gold_chain_prices gcp
                join gold_products g on g.id = gcp.gold_product_id and g.brand_id = b.id and g.status = 'released'
                where gcp.day = ${day}::date) as chains
        from brands b left join manufacturers m on m.id = b.manufacturer_id
        where b.id in (${ids})`),
      this.db.execute<{ brand_id: string; gid: string; name: string; name_en: string | null; image_url: string; min_price: number | null }>(sql`
        with p as (
          select g.brand_id, g.id as gid, g.canonical_name as name, g.canonical_name_en as name_en, g.image_url,
                 count(distinct gcp.chain_id) as n,
                 min(gcp.price) filter (where not gcp.second_class and not gcp.short_dated and not gcp.reduced) as min_price
          from gold_products g
          left join gold_chain_prices gcp on gcp.gold_product_id = g.id and gcp.day = ${day}::date
          ${inDepartment(departmentId)}
          where g.brand_id in (${ids}) and g.status = 'released' and g.image_url is not null
          group by g.id),
        ranked as (
          select p.*, row_number() over (partition by brand_id order by n desc, name, gid) as rn from p)
        select brand_id, gid, name, name_en, image_url, min_price
        from ranked where rn <= ${BRAND_DIRECTORY_PRODUCTS} order by brand_id, rn`),
    ]);
    for (const m of makers) {
      out.set(m.id, {
        chainCount: m.chains ?? 0,
        manufacturer: m.name ? { name: m.name, nameEn: m.name_en ?? undefined } : undefined,
        products: [],
      });
    }
    for (const r of picks) {
      out.get(r.brand_id)?.products.push({
        goldProductId: r.gid,
        name: r.name,
        nameEn: r.name_en ?? undefined,
        imageUrl: r.image_url,
        minPrice: r.min_price === null ? undefined : Number(r.min_price),
      });
    }
    return out;
  }

  /** the brand section's search: every brand with a released product with
   *  an image (own labels and logo-less brands too), each word of `q` in
   *  one of its names, aliases or translations, in either script; ranked
   *  like the section, paged in SQL, not cached */
  private async searchBrands(
    q: string,
    departmentId: string | undefined,
    page: number,
    pageSize: number,
    chain?: string,
    ownOnly = false,
  ): Promise<{ items: ILandingBrandRef[]; total: number }> {
    const match = brandNameMatch(q);
    const rows = await this.db.execute<{ id: string; name: string; name_en: string | null; logo_url: string | null; total: number }>(sql`
      select b.id, b.canonical_name as name, b.canonical_name_en as name_en, b.logo_url, count(*) over ()::int as total
      from brands b
      join gold_products g on g.brand_id = b.id and g.status = 'released' and g.image_url is not null
      ${departmentId ? sql`join categories c on c.id = g.category_id and coalesce(c.parent_id, c.id) = ${departmentId}::uuid` : sql``}
      where true ${match} ${soldAt(chain)} ${chain && ownOnly ? brandScope(chain, true) : sql``}
      group by b.id
      order by count(*) desc, b.canonical_name
      limit ${pageSize} offset ${page * pageSize}`);
    const total = rows[0]?.total ?? (page > 0 ? (await this.searchBrands(q, departmentId, 0, 1, chain, ownOnly)).total : 0);
    return {
      items: rows.map((r) => ({ id: r.id, name: r.name, nameEn: r.name_en ?? undefined, logoUrl: r.logo_url ?? undefined })),
      total,
    };
  }

  private async sectionDepartments(): Promise<ILandingDepartmentRef[]> {
    const rows = await this.db.execute<{ id: string; name: string; name_en: string | null; name_sq: string | null }>(sql`
      select d.id, d.name, d.name_en,
             (select t.name from category_translations t where t.category_id = d.id and t.locale = 'sq') as name_sq
      from gold_products g
      join brands b on b.id = g.brand_id and b.logo_url is not null and b.private_label_chain_id is null
      join categories c on c.id = g.category_id
      join categories d on d.id = coalesce(c.parent_id, c.id)
      where g.status = 'released' and g.image_url is not null
      group by d.id
      having count(distinct b.id) >= 2
      order by count(distinct b.id) desc, d.name`);
    return rows.map((r) => ({ id: r.id, name: r.name, nameEn: r.name_en ?? undefined, nameSq: r.name_sq ?? undefined }));
  }

  /** per chain, the brands (with a logo) with the most released gold it
   *  listed in the last 14 days; its own label counts, other chains' don't */
  private async chainBrands(): Promise<Map<string, ILandingBrandRef[]>> {
    const rows = await this.db.execute<{
      chain_id: string;
      id: string;
      name: string;
      name_en: string | null;
      logo_url: string;
    }>(sql`
      with sold as (
        select distinct r.chain_id, g.id as gid, g.brand_id
        from raw_products r
        join chains ch on ch.id = r.chain_id and ch.enabled
        join silver_products_gold_product l on l.silver_product_id = r.silver_product_id
        join gold_products g on g.id = l.gold_product_id and g.status = 'released' and g.image_url is not null
        where r.last_seen >= now() - interval '14 days' and g.brand_id is not null),
      counted as (
        select s.chain_id, b.id, b.canonical_name as name, b.canonical_name_en as name_en, b.logo_url,
               count(*) as n
        from sold s join brands b on b.id = s.brand_id
        where b.logo_url is not null
          and (b.private_label_chain_id is null or b.private_label_chain_id = s.chain_id)
        group by 1, 2, 3, 4, 5),
      ranked as (
        select *, row_number() over (partition by chain_id order by n desc, name) as rn from counted)
      select chain_id, id, name, name_en, logo_url from ranked
      where rn <= ${CHAIN_BRANDS}
      order by chain_id, rn`);
    const out = new Map<string, ILandingBrandRef[]>();
    for (const r of rows) {
      const list = out.get(r.chain_id) ?? [];
      list.push({ id: r.id, name: r.name, nameEn: r.name_en ?? undefined, logoUrl: r.logo_url });
      out.set(r.chain_id, list);
    }
    return out;
  }

  /**
   * Example products per hero chain and highlight department that day,
   * priced the way the app prices (silver legacy/checked, compared stores,
   * released gold with an image): promotions within PROMO_DISCOUNT_BAND
   * (widely sold first, then the deeper discount) and products cheaper than
   * their cross-chain median (sold at MIN_CHAINS_FOR_SAVER+ chains, at least
   * MIN_SAVER_RATIO of it, biggest saving first). The market median uses
   * every chain, like chain_stats.py's index. For the counting facts also:
   * products cheaper there than at every other enabled chain (strictly,
   * within the saver ratio), products no other enabled chain priced, and the
   * most widely sold, each with its full count; these cover
   * COUNT_FACT_DEPARTMENTS_EN too.
   */
  private async departmentProducts(
    day: string,
    only: { chainId?: string; departmentId?: string; limit?: number } = {},
  ): Promise<Map<string, IDepartmentProducts>> {
    const limit = only.limit ?? PRODUCTS_PER_HIGHLIGHT;
    const departments = sql.join(
      [...HIGHLIGHT_DEPARTMENTS_EN, ...COUNT_FACT_DEPARTMENTS_EN].map((d) => sql`${d}`),
      sql`, `,
    );
    const rows = await this.db.execute<{
      chain_id: string;
      dept: string;
      list: 'promo' | 'saver' | 'cheapest' | 'only' | 'popular';
      total: number;
      gid: string;
      name: string;
      name_en: string | null;
      image_url: string | null;
      price: number;
      regular: number | null;
      m: number | null;
    }>(sql`
      with cur as (
        select gcp.chain_id, gcp.gold_product_id as gid, coalesce(c.parent_id, c.id) as dept, gcp.price, gcp.regular
        from gold_chain_prices gcp
        join gold_products g on g.id = gcp.gold_product_id and g.status = 'released'
        join categories c on c.id = g.category_id
        join categories d on d.id = coalesce(c.parent_id, c.id) and d.name_en in (${departments})
        where gcp.day = ${day}::date and not gcp.second_class and not gcp.short_dated and not gcp.reduced
          and not exists (select 1 from unconfirmed_prices u where u.day = ${day}::date
                            and u.chain_id = gcp.chain_id and u.gold_product_id = gcp.gold_product_id)
          ${only.departmentId ? sql`and d.id = ${only.departmentId}::uuid` : sql``}),
      mkt as (
        select gid, percentile_cont(0.5) within group (order by price) as m, count(*) as n
        from cur group by 1 having count(*) >= 2 and max(price) <= 3 * min(price)),
      -- cn/lo/lo2: the enabled chains pricing the product, its lowest and next
      -- price (cheapest_on needs a strict lowest; cn = 1 is only_here). Window
      -- functions, not a join: the planner guesses cur at a few rows and a
      -- second join to an aggregate of it became a nested loop (minutes).
      x as (
        select cur.*, mkt.m, coalesce(mkt.n, 1) as n,
               count(*) over w as cn, min(cur.price) over w as lo,
               nth_value(cur.price, 2) over (w order by cur.price rows between unbounded preceding and unbounded following) as lo2,
               g.canonical_name as name, g.canonical_name_en as name_en, g.image_url
        from cur
        join chains ch on ch.id = cur.chain_id and ch.enabled
        join gold_products g on g.id = cur.gid and g.image_url is not null
        left join mkt using (gid)
        window w as (partition by cur.gid)),
      ranked as (
        select x.*, 'promo' as list,
               row_number() over (partition by chain_id, dept order by n desc, 1 - price / regular desc) as rn,
               count(*) over (partition by chain_id, dept) as total
        from x
        where regular is not null
          and 100 * (1 - price / regular) between ${PROMO_DISCOUNT_BAND.min} and ${PROMO_DISCOUNT_BAND.max}
        union all
        select x.*, 'saver' as list,
               row_number() over (partition by chain_id, dept order by price / m) as rn,
               count(*) over (partition by chain_id, dept) as total
        from x
        where m is not null and n >= ${MIN_CHAINS_FOR_SAVER} and price < m and price >= ${MIN_SAVER_RATIO} * m
        union all
        select x.*, 'cheapest' as list,
               row_number() over (partition by chain_id, dept order by price / m) as rn,
               count(*) over (partition by chain_id, dept) as total
        from x
        where cn >= 2 and price = lo and price < lo2 and m is not null and price >= ${MIN_SAVER_RATIO} * m
        union all
        select x.*, 'only' as list,
               row_number() over (partition by chain_id, dept order by name) as rn,
               count(*) over (partition by chain_id, dept) as total
        from x where cn = 1
        union all
        select x.*, 'popular' as list,
               row_number() over (partition by chain_id, dept order by cn desc, name) as rn,
               count(*) over (partition by chain_id, dept) as total
        from x)
      select chain_id, dept, list, total, gid, name, name_en, image_url, price, regular, m
      from ranked where rn <= ${limit}
        ${only.chainId ? sql`and chain_id = ${only.chainId}::uuid` : sql``}
      order by chain_id, dept, list, rn`);
    const ids = [...rows].map((r) => r.gid);
    const [images, brands] = await Promise.all([this.loadImages(ids), this.loadBrands(ids)]);
    const out = new Map<string, IDepartmentProducts>();
    for (const r of rows) {
      const key = productsKey(r.chain_id, r.dept);
      const entry = out.get(key) ?? { promos: [], savers: [] };
      const price = Number(r.price);
      const regularPrice = r.regular === null ? undefined : Number(r.regular);
      const product: ILandingProduct = {
        goldProductId: r.gid,
        name: r.name,
        nameEn: r.name_en ?? undefined,
        imageUrl: r.image_url ?? undefined,
        imageUrls: [],
        price,
        regularPrice: r.list === 'promo' ? regularPrice : undefined,
        discountPct: r.list === 'promo' && regularPrice ? Math.round(100 * (1 - price / regularPrice)) : undefined,
        marketPrice: r.m === null ? undefined : Number(r.m),
      };
      attachBrands(attachImages([product], images), brands);
      if (r.list === 'promo') entry.promos.push(product);
      else if (r.list === 'saver') entry.savers.push(product);
      else if (r.list === 'cheapest') {
        (entry.cheapest ??= []).push(product);
        entry.cheapestCount = Number(r.total);
      } else if (r.list === 'only') {
        (entry.onlyHere ??= []).push({ ...product, marketPrice: undefined });
        entry.onlyHereCount = Number(r.total);
      } else (entry.popular ??= []).push(product);
      out.set(key, entry);
    }
    return out;
  }

  /** the chain page: the chain, its slide's highlights and flyers from the
   *  cached hero (so the numbers match the home page) and its stores */
  /** every public product, brand and chain page for the web's sitemap;
   *  the same filters as productPage() (released, with an image) */
  async sitemap(): Promise<ISitemapEntries> {
    if (this.sitemapCache && Date.now() - this.sitemapCache.at < SITEMAP_CACHE_MS) return this.sitemapCache.value;
    const [products, brands, chains, companies] = await Promise.all([
      this.db.execute<{ id: string; image_url: string }>(
        sql`select id, image_url from gold_products where status = 'released' and image_url is not null order by id`,
      ),
      this.db.execute<{ id: string }>(sql`
        select distinct brand_id as id from gold_products
        where status = 'released' and image_url is not null and brand_id is not null order by 1`),
      this.db.execute<{ slug: string }>(sql`select slug from chains where enabled order by slug`),
      // companies whose page has a product (companyPage()'s 404 rule)
      this.db.execute<{ id: string }>(sql`
        with live as (
          select distinct b.id, b.manufacturer_id from gold_products g join brands b on b.id = g.brand_id
          where g.status = 'released' and g.image_url is not null and b.private_label_chain_id is null)
        select manufacturer_id as id from live where manufacturer_id is not null
        union
        select bd.company_id from brand_distributors bd join live on live.id = bd.brand_id where bd.country = 'MK'
        order by 1`),
    ]);
    const value: ISitemapEntries = {
      products: products.map((r) => r.id),
      productImages: Object.fromEntries(products.map((r) => [r.id, r.image_url])),
      brands: brands.map((r) => r.id),
      chains: chains.map((r) => r.slug),
      companies: companies.map((r) => r.id),
    };
    this.sitemapCache = { at: Date.now(), value };
    return value;
  }

  /** the /products page's rows, cached like the hero: every department
   *  (highlight departments first, then the biggest), or with
   *  `departmentId` its subcategories (biggest first), each with its
   *  PRODUCT_ROW_SIZE most widely sold products (then the deeper promotion)
   *  priced like the compare list */
  async productRows(query: TLandingProductRowsQuery, followedBy?: string): Promise<ILandingProductRows> {
    // a user's own rows ("My products" by category) change with every follow: never cached
    if (followedBy) return this.buildProductRows(query.departmentId, undefined, followedBy, query.q);
    // searches always run, like the compare list's
    if (query.q) return this.buildProductRows(query.departmentId, query.brandId, undefined, query.q);
    const key = `${query.departmentId ?? ''}|${query.brandId ?? ''}`;
    let slot = this.productRowSlots.get(key);
    if (!slot) {
      slot = {};
      this.productRowSlots.set(key, slot);
      if (this.productRowSlots.size > PRODUCT_CACHE_MAX_ENTRIES) {
        const oldest = this.productRowSlots.keys().next().value;
        if (oldest !== undefined) this.productRowSlots.delete(oldest);
      }
    }
    return this.cached(slot, () => this.buildProductRows(query.departmentId, query.brandId));
  }

  /** `brandId`: one brand's products (the brand page); `followedBy`: one user's followed products, released or not
   *  (My products), a row per department or, with `departmentId`, per
   *  subcategory. `q`: only the search's matches, the closest spelling
   *  first, rows and products alike */
  private async buildProductRows(departmentId?: string, brandId?: string, followedBy?: string, q?: string): Promise<ILandingProductRows> {
    let department: ILandingProductRows['department'];
    if (departmentId) {
      const [row] = await this.db.execute<{ id: string; name: string; name_en: string; name_sq: string | null }>(
        sql`select c.id, c.name, c.name_en, (select t.name from category_translations t where t.category_id = c.id and t.locale = 'sq') as name_sq
            from categories c where c.id = ${departmentId}::uuid and c.parent_id is null`,
      );
      if (!row) throw new NotFoundException('Department not found');
      department = { id: row.id, name: row.name, nameEn: row.name_en, nameSq: row.name_sq ?? undefined };
    }
    const day = await this.priceDay();
    if (!day) return { day, department, rows: [] };
    // rows are departments (each with its subcategories for chips) unless one is open
    const byDepartment = !departmentId;
    const closeness = searchCloseness(q);
    const cur = sql`
      cur as (
        select gcp.gold_product_id as gid, g.canonical_name as name, c.id as cat_id,
               ${byDepartment ? sql`coalesce(c.parent_id, c.id)` : sql`c.id`} as row_id,
               count(distinct gcp.chain_id) as n,
               max(100 * (1 - gcp.price / gcp.regular)) filter (
                 where gcp.regular > gcp.price and not gcp.second_class and not gcp.short_dated and not gcp.reduced
                   and 100 * (1 - gcp.price / gcp.regular) between ${PROMO_DISCOUNT_BAND.min} and ${PROMO_DISCOUNT_BAND.max}
               ) as best_cut,
               ${closeness ? sql`max(${closeness})` : sql`1`} as closeness
        from gold_chain_prices gcp
        join chains ch on ch.id = gcp.chain_id and ch.enabled
        join gold_products g on g.id = gcp.gold_product_id
          ${followedBy ? sql`` : sql`and g.status = 'released' and g.image_url is not null`}
        join categories c on c.id = g.category_id
          ${departmentId ? sql`and coalesce(c.parent_id, c.id) = ${departmentId}::uuid` : sql``}
        where gcp.day = ${day}::date
          ${searchFilter(q)}
          ${brandId ? sql`and g.brand_id = ${brandId}::uuid` : sql``}
          ${
            followedBy
              ? sql`and gcp.gold_product_id in (select gold_product_id from user_product_stats
                                              where user_id = ${followedBy}::uuid and not muted)`
              : sql``
          }
        group by 1, 2, 3, 4)`;
    // one query picks every row's products; the compare list prices them in one more
    const [picks, subs] = await Promise.all([
      this.db.execute<{ row_id: string; gid: string; total: number; closest: number }>(sql`
        with ${cur},
        ranked as (
          select cur.*, row_number() over (partition by row_id order by closeness desc, n desc, best_cut desc nulls last, name, gid) as rn,
                 (max(closeness) over (partition by row_id))::float as closest,
                 count(*) over (partition by row_id)::int as total
          from cur)
        select row_id, gid, total, closest from ranked where rn <= ${PRODUCT_ROW_SIZE} order by row_id, rn`),
      // each department row's subcategories (its chips), biggest first
      byDepartment
        ? this.db.execute<{ row_id: string; id: string; name: string; name_en: string | null; name_sq: string | null; total: number }>(sql`
            with ${cur}
            select cur.row_id, c.id, c.name, c.name_en,
                   (select t.name from category_translations t where t.category_id = c.id and t.locale = 'sq') as name_sq,
                   count(*)::int as total
            from cur join categories c on c.id = cur.cat_id
            group by 1, 2, 3, 4 order by cur.row_id, total desc, c.name`)
        : Promise.resolve([]),
    ]);
    if (!picks.length) return { day, department, rows: [] };
    const rowIds = [...new Set(picks.map((p) => p.row_id))];
    const gids = picks.map((p) => p.gid);
    const [cats, priced] = await Promise.all([
      this.db.execute<{ id: string; name: string; name_en: string | null; name_sq: string | null }>(sql`
        select c.id, c.name, c.name_en,
               (select t.name from category_translations t where t.category_id = c.id and t.locale = 'sq') as name_sq
        from categories c where c.id in (${sql.join(
          rowIds.map((id) => sql`${id}::uuid`),
          sql`, `,
        )})`),
      this.products({ page: 0, pageSize: gids.length }, followedBy, undefined, gids),
    ]);
    const byGid = new Map(priced.items.map((p) => [p.goldProductId, p]));
    const catById = new Map(cats.map((c) => [c.id, c]));
    const rows = rowIds.flatMap((id) => {
      const c = catById.get(id);
      const mine = picks.filter((p) => p.row_id === id);
      const items = mine.flatMap((p) => byGid.get(p.gid) ?? []);
      if (!c || !items.length) return [];
      const subcategories = subs
        .filter((r) => r.row_id === id)
        .map((r) => ({ category: { id: r.id, name: r.name, nameEn: r.name_en ?? undefined, nameSq: r.name_sq ?? undefined }, total: r.total }));
      return [
        {
          category: { id: c.id, name: c.name, nameEn: c.name_en ?? undefined, nameSq: c.name_sq ?? undefined },
          total: mine[0].total,
          items,
          ...(byDepartment ? { subcategories } : {}),
        },
      ];
    });
    const rank = (nameEn?: string) => {
      const i = (HIGHLIGHT_DEPARTMENTS_EN as readonly string[]).indexOf(nameEn ?? '');
      return i < 0 || departmentId ? Infinity : i;
    };
    const closest = new Map(picks.map((p) => [p.row_id, p.closest]));
    const near = (id: string) => closest.get(id) ?? 0;
    rows.sort((a, b) => near(b.category.id) - near(a.category.id) || (q ? 0 : rank(a.category.nameEn) - rank(b.category.nameEn)) || b.total - a.total);
    return { day, department, rows };
  }

  /** the /chains page: every enabled chain with its stores, most stores
   *  first; the stores follow the chain page's rules (no excluded or closed
   *  ones, a nationally priced chain shows its map-only branches) */
  async chainDirectory(): Promise<IChainDirectory> {
    return this.cached(this.chainDirectorySlot, async () => {
      const [chains, stores] = await Promise.all([
        this.db.execute<{
          id: string;
          slug: string;
          name: string;
          logo_url: string | null;
          logo_on_dark: boolean;
          website_url: string | null;
        }>(sql`select id, slug, name, logo_url, logo_on_dark, website_url from chains where enabled`),
        this.db.execute<
          TStoreRow & { chain_id: string; in_mall: boolean; business_status: string | null; hours: IStoreDayHours[] | null }
        >(sql`
          select s.chain_id, s.id, s.name, s.address, s.town, s.lat::text as lat, s.lng::text as lng,
                 s.geocode_confidence::text as geocode_confidence, s.in_mall, s.business_status, h.hours
          from stores s
          left join (
            select store_id, jsonb_agg(jsonb_build_object('source', source, 'weekday', weekday, 'opens', opens, 'closes', closes)) as hours
            from store_opening_hours group by store_id) h on h.store_id = s.id
          join chains c on c.id = s.chain_id and c.enabled
          where not s.excluded_from_comparison
            and coalesce(s.business_status, '') <> 'CLOSED_PERMANENTLY'
            and (s.locator_only or not exists (
              select 1 from stores l where l.chain_id = s.chain_id and l.locator_only))
          order by s.town nulls last, s.name`),
      ]);
      const byChain = new Map<string, IChainStore[]>();
      const today = skopjeDay(new Date());
      for (const r of stores) {
        const list = byChain.get(r.chain_id) ?? [];
        const openDays = storeOpenDays({ inMall: r.in_mall, town: r.town, hours: r.hours ?? [] }, today);
        list.push({
          ...toChainStore(r),
          ...(openDays.length ? { openDays } : {}),
          ...(r.business_status === 'CLOSED_TEMPORARILY' ? { isTemporarilyClosed: true } : {}),
        });
        byChain.set(r.chain_id, list);
      }
      const { counts, products } = await this.chainDirectoryProducts();
      return {
        chains: chains
          .map((c) => ({
            chain: {
              id: c.id,
              slug: c.slug,
              name: c.name,
              logoUrl: c.logo_url ?? undefined,
              logoOnDark: c.logo_on_dark || undefined,
              websiteUrl: c.website_url ?? undefined,
            },
            stores: byChain.get(c.id) ?? [],
            productCount: counts.get(c.id)?.products ?? 0,
            promoCount: counts.get(c.id)?.promos ?? 0,
            products: products.get(c.id) ?? [],
          }))
          .sort((a, b) => b.stores.length - a.stores.length || a.chain.name.localeCompare(b.chain.name)),
      };
    });
  }

  /** per chain on the price day: how many products and promotions, and
   *  CHAIN_DIRECTORY_PRODUCTS products at its own price (confirmed first-class
   *  prices only): promotions first (widely sold, then the deeper cut), then
   *  the most widely sold */
  private async chainDirectoryProducts(): Promise<{
    counts: Map<string, { products: number; promos: number }>;
    products: Map<string, ILandingProduct[]>;
  }> {
    const counts = new Map<string, { products: number; promos: number }>();
    const products = new Map<string, ILandingProduct[]>();
    const day = await this.priceDay();
    if (!day) return { counts, products };
    const isPromo = sql`(gcp.regular > gcp.price
      and 100 * (1 - gcp.price / gcp.regular) between ${PROMO_DISCOUNT_BAND.min} and ${PROMO_DISCOUNT_BAND.max})`;
    const [countRows, rows] = await Promise.all([
      this.db.execute<{ chain_id: string; products: number; promos: number }>(sql`
        select gcp.chain_id, count(distinct gcp.gold_product_id)::int as products,
               (count(distinct gcp.gold_product_id) filter (where ${isPromo} and not gcp.second_class and not gcp.short_dated and not gcp.reduced))::int as promos
        from gold_chain_prices gcp
        join gold_products g on g.id = gcp.gold_product_id and g.status = 'released' and g.image_url is not null
        where gcp.day = ${day}::date
        group by 1`),
      this.db.execute<{
        chain_id: string;
        gid: string;
        name: string;
        name_en: string | null;
        image_url: string;
        price: number;
        regular: number | null;
        promo: boolean;
      }>(sql`
        with n as (
          select gold_product_id as gid, count(distinct chain_id) as n
          from gold_chain_prices where day = ${day}::date group by 1),
        cur as (
          select gcp.chain_id, gcp.gold_product_id as gid, gcp.price, gcp.regular, ${isPromo} as promo, n.n,
                 g.canonical_name as name, g.canonical_name_en as name_en, g.image_url
          from gold_chain_prices gcp
          join chains ch on ch.id = gcp.chain_id and ch.enabled
          join gold_products g on g.id = gcp.gold_product_id and g.status = 'released' and g.image_url is not null
          join n on n.gid = gcp.gold_product_id
          where gcp.day = ${day}::date and not gcp.second_class and not gcp.short_dated and not gcp.reduced
            and not exists (select 1 from unconfirmed_prices u where u.day = ${day}::date
                              and u.chain_id = gcp.chain_id and u.gold_product_id = gcp.gold_product_id)),
        ranked as (
          select cur.*, row_number() over (
                   partition by chain_id
                   order by promo desc, n desc, case when promo then price / regular end, name, gid) as rn
          from cur)
        select chain_id, gid, name, name_en, image_url, price, regular, promo
        from ranked where rn <= ${CHAIN_DIRECTORY_PRODUCTS} order by chain_id, rn`),
    ]);
    for (const r of countRows) counts.set(r.chain_id, { products: r.products, promos: r.promos });
    const ids = rows.map((r) => r.gid);
    const [images, brands] = await Promise.all([this.loadImages(ids), this.loadBrands(ids)]);
    for (const r of rows) {
      const price = Number(r.price);
      const regular = r.regular === null ? undefined : Number(r.regular);
      const product: ILandingProduct = {
        goldProductId: r.gid,
        name: r.name,
        nameEn: r.name_en ?? undefined,
        imageUrl: r.image_url,
        imageUrls: [],
        price,
        regularPrice: r.promo ? regular : undefined,
        discountPct: r.promo && regular ? Math.round(100 * (1 - price / regular)) : undefined,
      };
      attachBrands(attachImages([product], images), brands);
      const list = products.get(r.chain_id) ?? [];
      list.push(product);
      products.set(r.chain_id, list);
    }
    return { counts, products };
  }

  async chainPage(slug: string): Promise<IChainPage> {
    const [c] = await this.db.execute<{
      id: string;
      slug: string;
      name: string;
      logo_url: string | null;
      website_url: string | null;
      logo_on_dark: boolean;
      brand_color: string | null;
    }>(sql`select id, slug, name, logo_url, website_url, logo_on_dark, brand_color from chains where slug = ${slug} and enabled`);
    if (!c) throw new NotFoundException('Chain not found');
    const hero = await this.hero();
    const slide = hero.slides.find((s) => s.chain.id === c.id);
    const rows = await this.db.execute<TStoreRow>(sql`
      select id, name, address, town, lat::text as lat, lng::text as lng, geocode_confidence::text as geocode_confidence
      from stores where chain_id = ${c.id}::uuid and not excluded_from_comparison
        -- Google says it has closed for good (google_store_locations.py)
        and coalesce(business_status, '') <> 'CLOSED_PERMANENTLY'
        -- a chain priced nationally (dm, Eurofarm) shows its map-only
        -- branches instead of its one synthetic store
        and (locator_only or not exists (
          select 1 from stores l where l.chain_id = ${c.id}::uuid and l.locator_only))
      order by name`);
    const stores = rows.map(toChainStore);
    const onlineShop = await loadOnlineShop(this.db, c.id);
    return {
      onlineShop,
      chain: {
        id: c.id,
        slug: c.slug,
        name: c.name,
        logoUrl: c.logo_url ?? undefined,
        logoOnDark: c.logo_on_dark || undefined,
        websiteUrl: c.website_url ?? undefined,
        brandColor: c.brand_color ?? undefined,
        // the products it listed on the stats day, for the page's header
        productCount: slide?.chain.productCount,
      },
      day: hero.day,
      highlights: slide?.highlights ?? [],
      flyers: slide?.flyers ?? [],
      priceLevel: slide?.priceLevel,
      priceMoves: slide?.priceMoves,
      stores,
      cities: storeCities(stores),
    };
  }

  /** the brand page's header: brand, manufacturer, subcategories and
   *  similar brands (cached per brand, like the hero) */
  async brandPage(id: string): Promise<IBrandPage> {
    const cached = this.brandPageCache.get(id);
    if (cached && Date.now() - cached.at < HERO_CACHE_MS) return cached.value;
    const brand = await this.loadCatalogBrand(id);
    if (!brand) throw new NotFoundException('Brand not found');
    const categories = await this.db.execute<{
      id: string;
      name: string;
      name_en: string | null;
      name_sq: string | null;
      parent_id: string | null;
      n: number;
    }>(sql`
      select c.id, c.name, c.name_en, (select t.name from category_translations t where t.category_id = c.id and t.locale = 'sq') as name_sq,
             c.parent_id, count(*)::int as n
      from gold_products g join categories c on c.id = g.category_id
      where g.brand_id = ${id}::uuid and g.status = 'released' and g.image_url is not null and ${PRICED_ON_LATEST_DAY}
      group by c.id order by n desc, c.name`);
    // brands with released products in the same subcategories, ranked by
    // the products they share there (the smaller side of each subcategory)
    const similar = await this.db.execute<{ id: string; name: string; name_en: string | null; logo_url: string | null }>(sql`
      with ours as (
        select category_id, count(*) as n from gold_products
        where brand_id = ${id}::uuid and status = 'released' and image_url is not null and category_id is not null
        group by 1),
      theirs as (
        select g.brand_id, g.category_id, count(*) as n from gold_products g
        join ours o on o.category_id = g.category_id
        where g.brand_id is not null and g.brand_id <> ${id}::uuid and g.status = 'released' and g.image_url is not null
        group by 1, 2)
      select b.id, b.canonical_name as name, b.canonical_name_en as name_en, b.logo_url
      from theirs t join ours o on o.category_id = t.category_id join brands b on b.id = t.brand_id
      where b.private_label_chain_id is null
      group by b.id
      order by b.logo_url is null, sum(least(t.n, o.n)) desc, b.canonical_name
      limit 30`);
    // the header's showcase: its most widely sold products, one per
    // subcategory first so the row shows the range; and how many chains sell it
    const showcase = await this.db.execute<{ id: string; name: string; name_en: string | null; image_url: string }>(sql`
      with p as (
        select g.id, g.canonical_name as name, g.canonical_name_en as name_en, g.image_url, g.category_id,
               (select count(distinct s.chain_id) from silver_products_gold_product l
                join silver_products s on s.id = l.silver_product_id where l.gold_product_id = g.id) as ch
        from gold_products g
        where g.brand_id = ${id}::uuid and g.status = 'released' and g.image_url is not null)
      select id, name, name_en, image_url from (
        select p.*, row_number() over (partition by category_id order by ch desc, name) as rn from p) x
      order by rn, ch desc, name
      limit ${BRAND_SHOWCASE_SIZE}`);
    const [chains] = await this.db.execute<{ n: number }>(sql`
      select count(distinct s.chain_id)::int as n
      from gold_products g
      join silver_products_gold_product l on l.gold_product_id = g.id
      join silver_products s on s.id = l.silver_product_id
      where g.brand_id = ${id}::uuid and g.status = 'released' and g.image_url is not null`);
    const value: IBrandPage = {
      brand,
      chainCount: Number(chains?.n ?? 0),
      showcase: showcase.map((g) => ({ id: g.id, name: g.name, nameEn: g.name_en ?? undefined, imageUrl: g.image_url })),
      categories: categories.map((c) => ({
        id: c.id,
        name: c.name,
        nameEn: c.name_en ?? undefined,
        nameSq: c.name_sq ?? undefined,
        parentId: c.parent_id ?? undefined,
        productCount: Number(c.n),
      })),
      productCount: categories.reduce((sum, c) => sum + Number(c.n), 0),
      similarBrands: similar.map((b) => ({ id: b.id, name: b.name, nameEn: b.name_en ?? undefined, logoUrl: b.logo_url ?? undefined })),
    };
    this.brandPageCache.set(id, { at: Date.now(), value });
    return value;
  }

  /** one released product: images, brand, every chain's price that day
   *  (the compare list's pricing), diet facts, ingredients and nutrition */
  /** the stores listing a product on the price day, per chain, cheapest
   *  chain first: the same listings gold_chain_prices counts (silver
   *  legacy/checked, compared stores, price > 0.2), read from price_stores for
   *  this one product (about 0.5 s for the most widely sold). `chains` is the
   *  regular price's; second-class, short-dated and reduced stock, offer rows
   *  of their own, are in `asides`, so each list matches its row's count. A
   *  chain with one national list gets no store list */
  async productStores(id: string): Promise<IProductStoreAvailability> {
    const day = await this.priceDay();
    if (!day) return { day, chains: [], asides: [] };
    const rows = await this.db.execute<{
      /** second-class produce */
      sc: boolean;
      short_dated: boolean;
      reduced: boolean;
      chain_id: string;
      slug: string;
      chain_name: string;
      logo_url: string | null;
      of: number | null;
      id: string;
      name: string;
      address: string | null;
      town: string | null;
      lat: string | null;
      lng: string | null;
      geocode_confidence: string | null;
      price: number;
      regular: number | null;
      usual: number | null;
    }>(sql`
      select ch.id as chain_id, ch.slug, ch.name as chain_name, ch.logo_url, cds.stores as of,
             st.id, st.name, st.address, st.town, st.lat::text as lat, st.lng::text as lng, st.geocode_confidence::text as geocode_confidence,
             (r.second_class and coalesce(d.name_en = 'Fruit & Vegetables', false)) as sc, r.short_dated, r.reduced,
             min(p.price)::float as price,
             max(p.regular_price) filter (where p.is_promo and p.regular_price > p.price
                                          and (p.promo_end is null or p.promo_end::date >= ${day}::date))::float as regular,
             gcp.usual
      from gold_products g
      join silver_products_gold_product l on l.gold_product_id = g.id
      join silver_products s on s.id = l.silver_product_id and s.check_status in ('legacy', 'checked')
      join raw_products r on r.silver_product_id = s.id
      join prices p on p.raw_product_id = r.id and p.price > 0.2
      join price_stores ps on ps.price_id = p.id and ps.first_seen <= ${day}::date and ps.last_seen >= ${day}::date
      join stores st on st.store_no = ps.store_no and not st.excluded_from_comparison
      join chains ch on ch.id = st.chain_id and ch.enabled
      left join categories c on c.id = g.category_id
      left join categories d on d.id = coalesce(c.parent_id, c.id)
      left join chain_day_stores cds on cds.day = ${day}::date and cds.chain_id = ch.id
      left join gold_chain_prices gcp on gcp.day = ${day}::date and gcp.chain_id = ch.id and gcp.gold_product_id = g.id
        and not gcp.second_class and not gcp.short_dated and not gcp.reduced
        and not r.second_class and not r.short_dated and not r.reduced
      where g.id = ${id}::uuid and g.status = 'released'
      group by ch.id, gcp.usual, cds.stores, st.id, sc, r.short_dated, r.reduced
      order by st.town nulls last, st.name`);
    const lists = new Map<string, IProductAsideStores>();
    for (const r of rows) {
      const key = [r.chain_id, r.sc, r.short_dated, r.reduced].join();
      let c = lists.get(key);
      if (!c) {
        const of = r.of ?? 0;
        c = {
          chain: { id: r.chain_id, slug: r.slug, name: r.chain_name, logoUrl: r.logo_url ?? undefined },
          of,
          oneList: of <= 1,
          stores: [],
          secondClass: r.sc,
          shortDated: r.short_dated,
          reduced: r.reduced,
        };
        lists.set(key, c);
      }
      c.stores.push({
        id: r.id,
        name: r.name,
        address: r.address ?? undefined,
        city: r.town ?? undefined,
        lat: r.lat !== null ? Number(r.lat) : undefined,
        lng: r.lng !== null ? Number(r.lng) : undefined,
        approximate: r.geocode_confidence !== null && Number(r.geocode_confidence) < EXACT_GEOCODE_CONFIDENCE,
        price: Number(r.price),
        regularPrice: checkedRegular(Number(r.price), r.regular === null ? null : Number(r.regular), r.usual),
      });
    }
    const cheapest = (c: IProductChainStores) => Math.min(...c.stores.map((st) => st.price));
    const list = [...lists.values()]
      .sort((a, b) => cheapest(a) - cheapest(b) || a.chain.name.localeCompare(b.chain.name))
      // a national list's one "store" isn't a store to show
      .map((c) => (c.oneList ? { ...c, stores: [] } : c));
    const isAside = (c: IProductAsideStores) => c.secondClass || c.shortDated || c.reduced;
    return {
      day,
      chains: list
        .filter((c) => !isAside(c))
        .map(({ chain, of, oneList, stores }) => ({ chain, of, oneList, stores })),
      asides: list.filter(isAside),
    };
  }

  /** "Is this a good price?" on the product page */
  async productPriceCheck(id: string): Promise<IProductPriceCheckResult> {
    const check = (await this.productPriceChecks([id])).checks[id];
    return check ? { check } : {};
  }

  /** The price graph: each chain's gold_price_history plus today's
   *  gold_chain_prices, the same prices "Is this a good price?" compares. */
  async productPriceHistory(id: string): Promise<IProductPriceHistory> {
    const day = await this.priceDay();
    if (!day) return { day: null, chains: [] };
    const rows = await this.db.execute<{
      chain_id: string; slug: string; name: string; logo_url: string | null;
      price: number; first_day: string | null; last_day: string | null;
    }>(sql`
      with priced as (
        select cp.chain_id, cp.price, null::date as first_day, null::date as last_day
        from gold_chain_prices cp
        where cp.day = ${day}::date and cp.gold_product_id = ${id}::uuid
          and not cp.second_class and not cp.short_dated and not cp.reduced and cp.price > 0
          and not exists (
            select 1 from unconfirmed_prices u
            where u.day = cp.day and u.chain_id = cp.chain_id and u.gold_product_id = cp.gold_product_id
          )
        union all
        select h.chain_id, h.price, h.first_day, h.last_day
        from gold_price_history h
        where h.gold_product_id = ${id}::uuid and h.first_day < ${day}::date
      )
      select x.chain_id, ch.slug, ch.name, ch.logo_url, x.price::float8 as price,
             x.first_day::text as first_day, x.last_day::text as last_day
      from priced x
      join gold_products g on g.id = ${id}::uuid and g.status = 'released'
      join chains ch on ch.id = x.chain_id and ch.enabled
      order by ch.name, x.first_day nulls last`);
    const byChain = new Map<string, { chain: ILandingChainRef; today?: number; runs: Omit<IPriceRun, 'chainId'>[] }>();
    for (const r of rows) {
      let c = byChain.get(r.chain_id);
      if (!c) {
        c = { chain: { id: r.chain_id, slug: r.slug, name: r.name, logoUrl: r.logo_url ?? undefined }, runs: [] };
        byChain.set(r.chain_id, c);
      }
      if (r.first_day && r.last_day) c.runs.push({ price: Number(r.price), firstDay: r.first_day, lastDay: r.last_day });
      else c.today = Number(r.price);
    }
    const chains = [...byChain.values()]
      .sort((a, b) => (a.today ?? Infinity) - (b.today ?? Infinity) || a.chain.name.localeCompare(b.chain.name))
      .map(({ chain, today, runs }) => ({ chain, steps: priceHistorySteps(day, today, runs) }));
    return { day, chains };
  }

  /**
   * "Is this a good price?" for the products on screen, by id; one without an answer
   * is left out. Each answer is kept in memory for an hour.
   */
  async productPriceChecks(ids: string[]): Promise<IProductPriceChecks> {
    const day = await this.priceDay();
    if (!day) return { checks: {} };
    const now = Date.now();
    const known = (id: string) => {
      const kept = this.priceChecks.get(id);
      return kept && kept.day === day && now - kept.at < PRICE_CHECK_CACHE_MS ? kept : undefined;
    };
    const wanted = [...new Set(ids)];
    const found = new Map(wanted.flatMap((id) => (known(id) ? [[id, known(id)?.check] as const] : [])));
    const missing = wanted.filter((id) => !found.has(id));
    if (missing.length > 0) {
      const asked = await this.computePriceChecks(day, missing);
      for (const id of missing) {
        const check = asked.get(id);
        found.set(id, check);
        // the oldest go first
        this.priceChecks.delete(id);
        this.priceChecks.set(id, { day, at: now, check });
      }
      for (const id of this.priceChecks.keys()) {
        if (this.priceChecks.size <= PRICE_CHECK_CACHE_MAX) break;
        this.priceChecks.delete(id);
      }
    }
    return { checks: Object.fromEntries([...found].flatMap(([id, check]) => (check ? [[id, check]] : []))) };
  }

  /**
   * Today's cheapest offer (gold_chain_prices, so it is the page's) against
   * each chain's prices on the days before it (gold_price_history, the same
   * medians, filled nightly by services/ingest's price_history.py).
   */
  private async computePriceChecks(day: string, ids: string[]): Promise<Map<string, IProductPriceCheck>> {
    const wanted = sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `);
    const rows = await this.db.execute<{
      gold_id: string; chain_id: string; price: number; first_day: string | null; last_day: string | null;
    }>(sql`
      with priced as (
        select cp.gold_product_id as gold_id, cp.chain_id, cp.price, null::date as first_day, null::date as last_day
        from gold_chain_prices cp
        where cp.day = ${day}::date and cp.gold_product_id in (${wanted})
          and not cp.second_class and not cp.short_dated and not cp.reduced and cp.price > 0
          and not exists (
            select 1 from unconfirmed_prices u
            where u.day = cp.day and u.chain_id = cp.chain_id and u.gold_product_id = cp.gold_product_id
          )
        union all
        select h.gold_product_id, h.chain_id, h.price, h.first_day, h.last_day
        from gold_price_history h
        where h.gold_product_id in (${wanted}) and h.first_day < ${day}::date
      )
      select x.gold_id, x.chain_id, x.price::float8 as price, x.first_day::text as first_day, x.last_day::text as last_day
      from priced x
      join gold_products g on g.id = x.gold_id and g.status = 'released'
      join chains ch on ch.id = x.chain_id and ch.enabled`);
    const byProduct = new Map<string, { today: { chainId: string; price: number }[]; runs: IPriceRun[] }>();
    for (const r of rows) {
      const of = byProduct.get(r.gold_id) ?? { today: [], runs: [] };
      const at = { chainId: r.chain_id, price: Number(r.price) };
      if (r.first_day && r.last_day) of.runs.push({ ...at, firstDay: r.first_day, lastDay: r.last_day });
      else of.today.push(at);
      byProduct.set(r.gold_id, of);
    }
    return new Map(
      [...byProduct].flatMap(([id, { today, runs }]) => {
        const check = priceCheckOf(day, today, runs);
        return check ? [[id, check] as const] : [];
      }),
    );
  }

  /** where a merged-away product's page went: follows gold_product_redirects
   *  (one row per merge, possibly chained) to the first product that still
   *  exists, and answers only if that one is public like productPage() */
  async productRedirect(id: string): Promise<IProductRedirect> {
    const [r] = await this.db.execute<{ id: string }>(sql`
      with recursive hop (id, depth) as (
        select new_gold_product_id, 1 from gold_product_redirects where old_gold_product_id = ${id}::uuid
        union all
        select r.new_gold_product_id, h.depth + 1 from gold_product_redirects r
        join hop h on r.old_gold_product_id = h.id
        where h.depth < 10 and not exists (select 1 from gold_products g where g.id = h.id)
      )
      select g.id from hop h join gold_products g on g.id = h.id
      where g.status = 'released' and g.image_url is not null and g.id <> ${id}::uuid
      order by h.depth limit 1`);
    if (!r) throw new NotFoundException('No redirect');
    return { goldProductId: r.id };
  }

  async productPage(id: string): Promise<IProductPage> {
    const [g] = await this.db.execute<{
      id: string;
      name: string;
      name_en: string | null;
      image_url: string;
      brand_id: string | null;
      size_value: string | null;
      size_unit: string | null;
      package_size: number;
      cat_id: string | null;
      cat_name: string | null;
      cat_name_en: string | null;
      cat_name_sq: string | null;
      dep_id: string | null;
      dep_name: string | null;
      dep_name_en: string | null;
      dep_name_sq: string | null;
      set_kind: string | null;
    }>(sql`
      select g.id, g.canonical_name as name, g.canonical_name_en as name_en, g.image_url, g.brand_id, g.set_kind,
             g.size_value, g.size_unit, g.package_size,
             c.id as cat_id, c.name as cat_name, c.name_en as cat_name_en,
             (select t.name from category_translations t where t.category_id = c.id and t.locale = 'sq') as cat_name_sq,
             d.id as dep_id, d.name as dep_name, d.name_en as dep_name_en,
             (select t.name from category_translations t where t.category_id = d.id and t.locale = 'sq') as dep_name_sq
      from gold_products g
      left join categories c on c.id = g.category_id
      left join categories d on d.id = coalesce(c.parent_id, c.id)
      where g.id = ${id}::uuid and g.status = 'released' and g.image_url is not null`);
    if (!g) throw new NotFoundException('Product not found');

    const [images, brand, priced, listDates, dietRows, labelRows, packRows, inPackRows, online] = await Promise.all([
      this.loadImageRows([id]),
      g.brand_id ? this.loadCatalogBrand(g.brand_id) : Promise.resolve(undefined),
      this.products({ page: 0, pageSize: 1 }, undefined, id),
      this.cached(this.listDatesSlot, () => loadOldListDates(this.db)),
      PRODUCT_LABEL_ENABLED
        ? this.db.execute<Record<string, unknown>>(sql`select * from gold_product_dietary where gold_product_id = ${id}::uuid`)
        : [],
      // the first source with data: the maker's own site, then the label
      // (GS1 MK, then other label sources), then Open Food Facts. Label rows
      // match by barcode, or name the product when the source has no barcode
      PRODUCT_LABEL_ENABLED
        ? this.db.execute<{
            source: 'label' | 'off';
            ingredients: string | null;
            lang: string | null;
            nutrition: Record<string, unknown> | null;
          }>(sql`
            select source, ingredients, lang, nutrition from (
              select 'label' as source, l.ingredients_text as ingredients, l.ingredients_lang as lang, l.nutrition,
                     case l.source when 'manufacturer' then 0 when 'gs1_mk' then 1 else 2 end as rank
              from product_label_data l
              where l.found and (l.gold_product_id = ${id}::uuid
                or l.barcode in (select b.barcode from gold_product_barcodes b where b.gold_product_id = ${id}::uuid))
              union all
              select 'off', pd.ingredients_text, null,
                     case when pd.energy_kcal is not null then json_build_object(
                       'energy_kcal', pd.energy_kcal, 'fat', pd.fat, 'saturated_fat', pd.saturated_fat,
                       'carbs', pd.carbohydrates, 'sugars', pd.sugars, 'fibre', pd.fiber,
                       'protein', pd.proteins, 'salt', pd.salt)::jsonb end, 3
              from gold_product_barcodes b join product_data pd on pd.barcode = b.barcode
              where b.gold_product_id = ${id}::uuid
            ) r order by rank`)
        : [],
      // pack contents (0101): an item links only when it has a public page
      this.db.execute<TPackRow & { label: string; quantity: number; unit_price: number | null }>(sql`
        select i.label, i.quantity, p.id, p.canonical_name as name, p.canonical_name_en as name_en, p.image_url,
               b.id as brand_id, b.canonical_name as brand_name, b.canonical_name_en as brand_name_en, b.logo_url as brand_logo_url,
               (select round(min(cp.price)::numeric, 2)::float8
                from gold_chain_prices cp
                join chains ch on ch.id = cp.chain_id and ch.enabled
                where cp.gold_product_id = p.id and cp.day = (select max(day) from gold_chain_prices)
                  and not cp.second_class and not cp.short_dated and not cp.reduced and cp.price > 0
                  and not exists (
                    select 1 from unconfirmed_prices u
                    where u.day = cp.day and u.chain_id = cp.chain_id and u.gold_product_id = cp.gold_product_id
                  )) as unit_price
        from gold_pack_items i
        left join gold_products p on p.id = i.item_gold_product_id and p.status = 'released' and p.image_url is not null
        left join brands b on b.id = p.brand_id
        where i.pack_gold_product_id = ${id}::uuid order by i.position, i.created_at`),
      this.db.execute<TPackRow>(sql`
        select distinct p.id, p.canonical_name as name, p.canonical_name_en as name_en, p.image_url,
               b.id as brand_id, b.canonical_name as brand_name, b.canonical_name_en as brand_name_en, b.logo_url as brand_logo_url
        from gold_pack_items i join gold_products p on p.id = i.pack_gold_product_id
        left join brands b on b.id = p.brand_id
        where i.item_gold_product_id = ${id}::uuid and p.status = 'released' and p.image_url is not null
        order by p.canonical_name limit 12`),
      loadOnlineOffers(this.db, id),
    ]);
    const item = priced.items[0];
    // a set's or pack's parts' brands in full, for one "About the brand" block each
    const partBrandIds = [...new Set(packRows.map((r) => r.brand_id).filter((b): b is string => Boolean(b)))];
    const partBrands = (
      await Promise.all(partBrandIds.map((b) => (b === g.brand_id ? Promise.resolve(brand) : this.loadCatalogBrand(b))))
    ).filter((b): b is ICatalogBrand => Boolean(b));
    // a Macedonian list before one in another language (vincinni.com's is English)
    const withIngredients = labelRows.find((r) => r.ingredients && r.lang === 'mk') ?? labelRows.find((r) => r.ingredients);
    const withNutrition = labelRows.find((r) => r.nutrition && Object.values(r.nutrition).some((v) => v !== null));
    const num = (v: unknown) => (v === null || v === undefined || v === '' ? undefined : Number(v));
    const nut = withNutrition?.nutrition;
    const d = dietRows[0];
    const flag = (k: string) => (d?.[k] === null || d?.[k] === undefined ? undefined : Boolean(d[k]));
    const list = (k: string) => (Array.isArray(d?.[k]) && (d[k] as string[]).length ? (d[k] as string[]) : undefined);
    const usesOff = withIngredients?.source === 'off' || withNutrition?.source === 'off';
    return {
      goldProductId: g.id,
      name: g.name,
      nameEn: g.name_en ?? undefined,
      imageUrls: images.get(id)?.length ? images.get(id)!.map((i) => i.url) : [g.image_url],
      imageAlts: images.get(id)?.length ? images.get(id)!.map((i) => i.shows) : [null],
      sizeLabel: sizeLabelOf(g.size_value === null ? null : Number(g.size_value), g.size_unit, g.package_size),
      size:
        g.size_value !== null && g.size_unit && Number(g.size_value) > 0
          ? { value: Number(g.size_value), unit: g.size_unit, packageSize: g.package_size }
          : undefined,
      category: g.cat_id ? { id: g.cat_id, name: g.cat_name!, nameEn: g.cat_name_en ?? undefined, nameSq: g.cat_name_sq ?? undefined } : undefined,
      department: g.dep_id ? { id: g.dep_id, name: g.dep_name!, nameEn: g.dep_name_en ?? undefined, nameSq: g.dep_name_sq ?? undefined } : undefined,
      brand,
      day: priced.day,
      offers: (item?.offers ?? []).map((o) => ({
        ...o,
        listDate: listDates.get(o.chain.slug),
      })),
      onlineOffers: online.length ? online : undefined,
      marketPrice: item?.marketPrice,
      dietary: d
        ? {
            containsMeat: flag('contains_meat'),
            containsPork: flag('contains_pork'),
            containsFish: flag('contains_fish'),
            containsDairy: flag('contains_dairy'),
            containsEgg: flag('contains_egg'),
            containsAlcohol: flag('contains_alcohol'),
            halalCertified: flag('halal_certified'),
            kosherCertified: flag('kosher_certified'),
            isVegan: flag('is_vegan'),
            isVegetarian: flag('is_vegetarian'),
            posno: posnoOf({
              containsMeat: flag('contains_meat'),
              containsFish: flag('contains_fish'),
              containsDairy: flag('contains_dairy'),
              containsEgg: flag('contains_egg'),
              containsOil: flag('contains_oil'),
            }),
            allergens: list('allergens'),
            allergensComplete: Boolean(d.allergens_complete),
            allergenTraces: list('allergen_traces'),
            additives: list('additives'),
            novaGroup: num(d.nova_group),
            nutriScore: (d.nutri_score as string | null) ?? undefined,
          }
        : undefined,
      ingredients: withIngredients?.ingredients
        ? { text: withIngredients.ingredients, lang: withIngredients.lang ?? undefined }
        : undefined,
      nutrition: nut
        ? {
            energyKcal: num(nut.energy_kcal),
            fat: num(nut.fat),
            saturatedFat: num(nut.saturated_fat),
            carbohydrates: num(nut.carbs),
            sugars: num(nut.sugars),
            fiber: num(nut.fibre),
            proteins: num(nut.protein),
            salt: num(nut.salt),
          }
        : undefined,
      dataCredit: usesOff ? 'Open Food Facts (ODbL)' : undefined,
      partBrands: partBrands.length ? partBrands : undefined,
      packContents: packRows.length
        ? [...packRows].map((r) => ({
            label: r.label,
            quantity: r.quantity,
            product: toPackRef(r),
            unitPrice: r.unit_price ?? undefined,
          }))
        : undefined,
      setKind: g.set_kind === 'gift' || g.set_kind === 'bundle' ? g.set_kind : undefined,
      inPacks: inPackRows.length ? [...inPackRows].map((r) => toPackRef(r)!) : undefined,
    };
  }

  /** a brand with its manufacturer and own-label chain, for the public pages */
  /**
   * The /companies page: every company with a page (companyPage()'s rule: a
   * brand it makes or distributes in North Macedonia has a released product
   * with an image; own labels left out), most products first, with its
   * description, brand and product counts and its top COMPANY_DIRECTORY_BRANDS
   * brands (logos for the card); optionally a name search, a department
   * (counts and brands then cover only that department's products) and a
   * country. Paged in SQL; the chips (departments, countries) are cached
   * while nothing is filtered.
   */
  async companyDirectory(query: TLandingCompanyDirectoryQuery): Promise<ICompanyDirectory> {
    const { page, pageSize } = query;
    const live = sql`
      select b.id as brand_id, b.canonical_name, b.canonical_name_en, b.logo_url, b.manufacturer_id,
             (count(*) filter (where ${PRICED_ON_LATEST_DAY}))::int as n
      from brands b join gold_products g on g.brand_id = b.id and g.status = 'released' and g.image_url is not null
      ${inDepartment(query.departmentId)}
      where b.private_label_chain_id is null group by b.id`;
    const links = sql`
      select manufacturer_id as company_id, live.* from live where manufacturer_id is not null
      union
      select bd.company_id, live.* from brand_distributors bd join live on live.brand_id = bd.brand_id
      where bd.country = 'MK'`;
    const rows = await this.db.execute<{
      id: string;
      name: string;
      name_en: string | null;
      name_sq: string | null;
      kind: string | null;
      country: string | null;
      logo_url: string | null;
      description: string | null;
      description_mk: string | null;
      description_sq: string | null;
      brands: number;
      products: number;
      total: number;
    }>(sql`
      with live as (${live}), links as (${links}),
      agg as (select company_id, count(*)::int as brands, sum(n)::int as products from links group by company_id)
      select m.id, m.name, m.name_en, m.kind, m.country, m.logo_url, m.description, agg.brands, agg.products,
             (select t.name from manufacturer_translations t where t.manufacturer_id = m.id and t.locale = 'sq') as name_sq,
             (select t.description from manufacturer_translations t where t.manufacturer_id = m.id and t.locale = 'mk') as description_mk,
             (select t.description from manufacturer_translations t where t.manufacturer_id = m.id and t.locale = 'sq') as description_sq,
             count(*) over ()::int as total
      from agg join manufacturers m on m.id = agg.company_id
      where true ${query.q ? companyNameMatch(query.q) : sql``} ${query.country ? sql`and m.country = ${query.country}` : sql``}
      order by agg.products desc, m.name
      limit ${pageSize} offset ${page * pageSize}`);
    // past the last page the window count is gone: ask for the first row's
    const total = rows[0]?.total ?? (page > 0 ? (await this.companyDirectory({ ...query, page: 0, pageSize: 1 })).total : 0);
    const top = new Map<string, ILandingBrandRef[]>();
    if (rows.length) {
      const ids = sql.join(
        rows.map((r) => sql`${r.id}::uuid`),
        sql`, `,
      );
      const brandRows = await this.db.execute<{ company_id: string; brand_id: string; name: string; name_en: string | null; logo_url: string | null }>(sql`
        with live as (${live}), links as (${links}),
        ranked as (
          select *, row_number() over (partition by company_id order by n desc, canonical_name) as r
          from links where company_id in (${ids}))
        select company_id, brand_id, canonical_name as name, canonical_name_en as name_en, logo_url
        from ranked where r <= ${COMPANY_DIRECTORY_BRANDS}
        order by company_id, r`);
      for (const b of brandRows) {
        const list = top.get(b.company_id) ?? [];
        list.push({ id: b.brand_id, name: b.name, nameEn: b.name_en ?? undefined, logoUrl: b.logo_url ?? undefined });
        top.set(b.company_id, list);
      }
    }
    const facets =
      query.q || query.departmentId || query.country
        ? await this.companyDirectoryFacets(query)
        : await this.cached(this.companyDirectoryFacetsSlot, () => this.companyDirectoryFacets());
    return {
      items: rows.map((r) => ({
        id: r.id,
        name: r.name,
        nameEn: r.name_en ?? undefined,
        nameSq: r.name_sq ?? undefined,
        kind: (r.kind ?? undefined) as CompanyKindEnum | undefined,
        country: r.country ?? undefined,
        logoUrl: r.logo_url ?? undefined,
        description: r.description ?? undefined,
        descriptionMk: r.description_mk ?? undefined,
        descriptionSq: r.description_sq ?? undefined,
        brandCount: Number(r.brands),
        productCount: Number(r.products),
        topBrands: top.get(r.id) ?? [],
      })),
      total,
      page,
      pageSize,
      ...facets,
    };
  }

  /** the /companies chips: departments with how many companies have a
   *  product there (highlight departments first, like /brands), and
   *  countries with how many companies with a page come from each. A chip
   *  counts what picking it would list, so each row follows the search and
   *  the other row's pick, not its own. Every chip is returned, at 0 too, in
   *  the unfiltered order, so the rows don't reshuffle on a pick. */
  private async companyDirectoryFacets(
    { q, departmentId, country }: Partial<TLandingCompanyDirectoryQuery> = {},
  ): Promise<Pick<ICompanyDirectory, 'departments' | 'countries'>> {
    const nameMatch = q ? companyNameMatch(q) : sql``;
    const links = sql`
      with live as (
        select b.id as brand_id, b.manufacturer_id, d.id as dept_id
        from brands b
        join gold_products g on g.brand_id = b.id and g.status = 'released' and g.image_url is not null
        join categories c on c.id = g.category_id
        join categories d on d.id = coalesce(c.parent_id, c.id)
        where b.private_label_chain_id is null group by b.id, d.id)
      select manufacturer_id as company_id, dept_id from live where manufacturer_id is not null
      union
      select bd.company_id, live.dept_id from brand_distributors bd join live on live.brand_id = bd.brand_id where bd.country = 'MK'`;
    const [departments, countries] = await Promise.all([
      this.db.execute<{ id: string; name: string; name_en: string | null; name_sq: string | null; companies: number }>(sql`
        with links as (${links})
        select d.id, d.name, d.name_en,
               (select t.name from category_translations t where t.category_id = d.id and t.locale = 'sq') as name_sq,
               count(distinct m.id) filter (where true ${country ? sql`and m.country = ${country}` : sql``} ${nameMatch})::int as companies
        from links join categories d on d.id = links.dept_id
        join manufacturers m on m.id = links.company_id
        group by d.id order by count(distinct m.id) desc, d.name`),
      this.db.execute<{ country: string; companies: number }>(sql`
        with links as (${links})
        select m.country,
               count(distinct m.id) filter (where true ${departmentId ? sql`and links.dept_id = ${departmentId}::uuid` : sql``} ${nameMatch})::int as companies
        from links join manufacturers m on m.id = links.company_id
        where m.country is not null
        group by m.country order by count(distinct m.id) desc, m.country`),
    ]);
    const rank = (nameEn: string | null) => {
      const i = (HIGHLIGHT_DEPARTMENTS_EN as readonly string[]).indexOf(nameEn ?? '');
      return i < 0 ? Infinity : i;
    };
    return {
      departments: departments
        .sort((a, b) => rank(a.name_en) - rank(b.name_en) || 0) // stable: the rest stay in SQL order
        .map((r) => ({ id: r.id, name: r.name, nameEn: r.name_en ?? undefined, nameSq: r.name_sq ?? undefined, companyCount: r.companies })),
      countries: countries.map((r) => ({ country: r.country, companyCount: r.companies })),
    };
  }

  /**
   * The company page's header: the company (name per locale, kind, country,
   * website, logo, description), the brands it makes and the brands it
   * distributes in North Macedonia (released products with an image; own
   * labels left out), and the departments of their products. 404 when none
   * of its brands has such a product. Cached 10 minutes per company.
   */
  async companyPage(id: string): Promise<ICompanyPage> {
    const cached = this.companyPageCache.get(id);
    if (cached && Date.now() - cached.at < HERO_CACHE_MS) return cached.value;
    const [c] = await this.db.execute<Record<string, string | null>>(sql`
      select m.id, m.name, m.name_en, m.kind, m.country, m.logo_url, m.logo_on_dark::text, m.website_url, m.description,
             (select t.name from manufacturer_translations t where t.manufacturer_id = m.id and t.locale = 'sq') as name_sq,
             (select t.description from manufacturer_translations t where t.manufacturer_id = m.id and t.locale = 'mk') as description_mk,
             (select t.description from manufacturer_translations t where t.manufacturer_id = m.id and t.locale = 'sq') as description_sq
      from manufacturers m where m.id = ${id}::uuid`);
    if (!c) throw new NotFoundException('Company not found');
    const brandRows = await this.db.execute<{
      id: string;
      name: string;
      name_en: string | null;
      logo_url: string | null;
      logo_on_dark: boolean;
      made: boolean;
      n: number;
    }>(sql`
      select b.id, b.canonical_name as name, b.canonical_name_en as name_en, b.logo_url, b.logo_on_dark,
             b.manufacturer_id is not distinct from ${id}::uuid as made,
             (select count(*)::int from gold_products g
              where g.brand_id = b.id and g.status = 'released' and g.image_url is not null and ${PRICED_ON_LATEST_DAY}) as n
      from brands b where b.id in ${companyBrandIds(id)}
        and exists (select 1 from gold_products r where r.brand_id = b.id and r.status = 'released' and r.image_url is not null)`);
    const toBrand = (b: (typeof brandRows)[number]): ICompanyBrand => ({
      id: b.id,
      name: b.name,
      nameEn: b.name_en ?? undefined,
      logoUrl: b.logo_url ?? undefined,
      logoOnDark: b.logo_on_dark || undefined,
      productCount: Number(b.n),
    });
    const { madeBrands, distributedBrands } = companyBrandGroups(
      brandRows.filter((b) => b.made).map(toBrand),
      brandRows.filter((b) => !b.made).map(toBrand),
    );
    // the page exists for any released product, priced today or not
    if (!brandRows.length) throw new NotFoundException('Company not found');
    const departments = await this.db.execute<{ id: string; name: string; name_en: string | null; name_sq: string | null; n: number }>(sql`
      select d.id, d.name, d.name_en,
             (select t.name from category_translations t where t.category_id = d.id and t.locale = 'sq') as name_sq,
             count(*)::int as n
      from gold_products g
      join categories c on c.id = g.category_id
      join categories d on d.id = coalesce(c.parent_id, c.id)
      where g.brand_id in ${companyBrandIds(id)} and g.status = 'released' and g.image_url is not null
        and ${PRICED_ON_LATEST_DAY}
      group by d.id order by n desc, d.name`);
    const opt = (v: string | null) => v ?? undefined;
    const value: ICompanyPage = {
      company: {
        id: c.id!,
        name: c.name!,
        nameEn: opt(c.name_en),
        nameSq: opt(c.name_sq),
        kind: opt(c.kind) as CompanyKindEnum | undefined,
        country: opt(c.country),
        logoUrl: opt(c.logo_url),
        logoOnDark: c.logo_on_dark === 'true' || undefined,
        websiteUrl: opt(c.website_url),
        description: opt(c.description),
        descriptionMk: opt(c.description_mk),
        descriptionSq: opt(c.description_sq),
      },
      madeBrands,
      distributedBrands,
      departments: departments.map((d) => ({
        id: d.id,
        name: d.name,
        nameEn: opt(d.name_en),
        nameSq: opt(d.name_sq),
        productCount: Number(d.n),
      })),
      productCount: departments.reduce((sum, d) => sum + Number(d.n), 0),
    };
    this.companyPageCache.set(id, { at: Date.now(), value });
    return value;
  }

  /** one page of a company's deals today: the home page's deals (same
   *  pricing, discount band and exclusions) of the brands on its page */
  async companyDeals(id: string, query: TLandingCompanyDealsQuery): Promise<ILandingDealsPage> {
    const page = await this.companyPage(id);
    const lists = await this.dealLists();
    const deals = dealsOfBrands(
      lists.every,
      [...page.madeBrands, ...page.distributedBrands].map((b) => b.id),
    );
    const start = query.page * query.pageSize;
    return {
      day: lists.day,
      items: deals.slice(start, start + query.pageSize),
      total: deals.length,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  /** the company's brands with released products (made or distributed in
   *  North Macedonia, own labels left out), most products first: the few
   *  the manufacturer card lists */
  private async companyTopBrands(companyId: string): Promise<ILandingBrandRef[]> {
    const rows = await this.db.execute<{
      id: string;
      name: string;
      name_en: string | null;
      logo_url: string | null;
      logo_on_dark: boolean;
    }>(sql`
      select b.id, b.canonical_name as name, b.canonical_name_en as name_en, b.logo_url, b.logo_on_dark
      from brands b join gold_products g on g.brand_id = b.id and g.status = 'released' and g.image_url is not null
      where b.id in ${companyBrandIds(companyId)}
      group by b.id order by count(*) desc, b.canonical_name limit ${COMPANY_CARD_BRANDS}`);
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      nameEn: r.name_en ?? undefined,
      logoUrl: r.logo_url ?? undefined,
      logoOnDark: r.logo_on_dark || undefined,
    }));
  }

  private async loadCatalogBrand(id: string): Promise<ICatalogBrand | undefined> {
    const [b] = await this.db.execute<Record<string, string | null>>(sql`
      select b.id, b.canonical_name, b.canonical_name_en, b.logo_url, b.logo_on_dark::text, b.image_url, b.website_url, b.description,
             m.id as m_id, m.name as m_name, m.name_en as m_name_en, m.country as m_country,
             m.logo_url as m_logo_url, m.logo_on_dark::text as m_logo_on_dark, m.website_url as m_website_url, m.description as m_description,
             m.kind as m_kind, d.id as d_id, d.name as d_name, d.name_en as d_name_en, d.kind as d_kind,
             d.country as d_country, d.logo_url as d_logo_url, d.logo_on_dark::text as d_logo_on_dark,
             d.website_url as d_website_url, d.description as d_description,
             (select t.description from manufacturer_translations t where t.manufacturer_id = d.id and t.locale = 'mk') as d_description_mk,
             (select t.description from manufacturer_translations t where t.manufacturer_id = d.id and t.locale = 'sq') as d_description_sq,
             (select t.description from brand_translations t where t.brand_id = b.id and t.locale = 'mk') as description_mk,
             (select t.description from brand_translations t where t.brand_id = b.id and t.locale = 'sq') as description_sq,
             (select t.description from manufacturer_translations t where t.manufacturer_id = m.id and t.locale = 'mk') as m_description_mk,
             (select t.description from manufacturer_translations t where t.manufacturer_id = m.id and t.locale = 'sq') as m_description_sq,
             ch.id as ch_id, ch.slug as ch_slug, ch.name as ch_name, ch.logo_url as ch_logo_url
      from brands b
      left join manufacturers m on m.id = b.manufacturer_id
      left join manufacturers d on d.id = (
        select bd.company_id from brand_distributors bd
        where bd.brand_id = b.id and bd.country = 'MK' order by bd.created_at, bd.company_id limit 1)
      left join chains ch on ch.id = b.private_label_chain_id
      where b.id = ${id}::uuid`);
    if (!b) return undefined;
    const opt = (v: string | null) => v ?? undefined;
    // postgres booleans come back as 'true'/'false' text here (cast above)
    const dark = (v: string | null) => v === 'true' || undefined;
    const [mBrands, dBrands] = await Promise.all([
      b.m_id ? this.companyTopBrands(b.m_id) : Promise.resolve(undefined),
      b.d_id ? this.companyTopBrands(b.d_id) : Promise.resolve(undefined),
    ]);
    // `m_*` columns: the manufacturer, `d_*`: the distributor
    const company = (p: 'm' | 'd'): ICatalogManufacturer | undefined =>
      b[`${p}_id`]
        ? {
            id: b[`${p}_id`]!,
            name: b[`${p}_name`]!,
            nameEn: opt(b[`${p}_name_en`]),
            kind: opt(b[`${p}_kind`]) as CompanyKindEnum | undefined,
            country: opt(b[`${p}_country`]),
            logoUrl: opt(b[`${p}_logo_url`]),
            logoOnDark: dark(b[`${p}_logo_on_dark`]),
            websiteUrl: opt(b[`${p}_website_url`]),
            description: opt(b[`${p}_description`]),
            descriptionMk: opt(b[`${p}_description_mk`]),
            descriptionSq: opt(b[`${p}_description_sq`]),
            brands: p === 'm' ? mBrands : dBrands,
          }
        : undefined;
    return {
      id: b.id!,
      name: b.canonical_name!,
      nameEn: opt(b.canonical_name_en),
      logoUrl: opt(b.logo_url),
      logoOnDark: dark(b.logo_on_dark),
      imageUrl: opt(b.image_url),
      websiteUrl: opt(b.website_url),
      description: opt(b.description),
      descriptionMk: opt(b.description_mk),
      descriptionSq: opt(b.description_sq),
      manufacturer: company('m'),
      distributor: company('d'),
      privateLabelChain: b.ch_id
        ? { id: b.ch_id, slug: b.ch_slug!, name: b.ch_name!, logoUrl: opt(b.ch_logo_url) }
        : undefined,
    };
  }
}
