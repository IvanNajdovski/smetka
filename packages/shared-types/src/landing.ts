import type { IChainStore } from './catalog';

/** what a hero highlight claims about a chain in one department */
export enum LandingHighlightKindEnum {
  /** lowest price index among the hero chains (identical products only) */
  Cheapest = 'cheapest',
  /** price index below the market, though not the lowest */
  BelowMarket = 'below_market',
  /** most products on promotion among the hero chains */
  MostPromos = 'most_promos',
  /** most distinct products among the hero chains */
  MostChoice = 'most_choice',
  /** the chain's deepest promotions in a department (no ranking) */
  TopDiscount = 'top_discount',
  /** products this chain sells for less than every other chain that day
   *  (chains outside the hero only; no ranking) */
  CheapestOn = 'cheapest_on',
  /** products no other chain listed that day (chains outside the hero only) */
  OnlyHere = 'only_here',
  /** the chain's range in a department (chains outside the hero only) */
  Range = 'range',
}

export interface ILandingHighlight {
  kind: LandingHighlightKindEnum;
  departmentId: string;
  departmentName: string;
  departmentNameEn: string;
  /** Albanian (category_translations), when there is one */
  departmentNameSq?: string;
  /** cheapest/below_market: the price index (0.92 = 8% below the market);
   *  most_promos: promoted products; most_choice: products;
   *  top_discount: the deepest discount shown, 0-100;
   *  cheapest_on / only_here / range: a product count */
  value: number;
  /** products the price index compared (cheapest/below_market only) */
  productsCompared?: number;
  /** hero chains ranked in that department */
  chainsRanked: number;
  /** products at this chain that back the claim (cheaper than the market,
   *  or on promotion), best first */
  products: ILandingProduct[];
}

export interface ILandingProduct {
  goldProductId: string;
  name: string;
  nameEn?: string;
  imageUrl?: string;
  /** every image of the gold product in display order (the first is
   *  `imageUrl`); more than one shows a gallery on the card */
  imageUrls: string[];
  /** no public product page (not released, or no photo): only My products
   *  sends these, for what a scanned receipt matched; shown unlinked */
  unlisted?: boolean;
  /** median price across the chain's stores that day, MKD */
  price: number;
  /** on promotion: the median regular price */
  regularPrice?: number;
  /** on promotion: 0-100 */
  discountPct?: number;
  /** the product's median price across the chains that sell it */
  marketPrice?: number;
  /** the gold product's brand (its own spelling; `nameEn` when it has one) */
  brand?: ILandingBrandRef;
  /** its subcategory, only when it has no brand (loose fruit, meat): the card
   *  names it on the brand's line. A display fallback, never a brand */
  category?: ILandingCategoryRef;
  /** Total quantity across all listed contents, including items without a linked product. */
  packItemCount?: number;
  /** Linked parts' brands in contents order, once each. */
  brands?: ILandingBrandRef[];
  /** its department (the category's main one); only with `ids` (the shopping list groups by it) */
  department?: ILandingDepartmentRef;
  /** sold by weight: `price` is per kg; only with `ids`, like `department` */
  byWeight?: boolean;
}

export interface ILandingBrandRef {
  id: string;
  name: string;
  nameEn?: string;
  logoUrl?: string;
  /** light ink on transparency: show it on the dark logo plate */
  logoOnDark?: boolean;
}

/** a chain's current flyer, archived by services/ingest's fetch_flyers.py */
export interface IChainFlyer {
  /** chain_flyers.id: the site's viewer is /chains/<slug>/flyers/<id> */
  id: string;
  title?: string;
  /** the chain's own page for the flyer */
  viewerUrl: string;
  /** our archived PDF on R2 (the chain's, or one built from its flipbook pages);
   *  absent when only the chain's own viewer has it (Ramstore). Older rows
   *  hold a relative /uploads path. */
  pdfUrl?: string;
  coverUrl?: string;
  validFrom?: string;
  validTo?: string;
}

export interface ILandingSlide {
  chain: {
    id: string;
    slug: string;
    name: string;
    logoUrl?: string;
    /** light ink on transparency: show it on the dark logo plate */
    logoOnDark?: boolean;
    websiteUrl?: string;
    /** the chain's own colour (#rrggbb) for the slide's accent */
    brandColor?: string;
    /** a paid hero place (1-3): the slide says it's promoted */
    heroPosition?: number;
    /** stores it prices (none for a chain priced nationally) and the
     *  products it listed on the stats day */
    storeCount?: number;
    productCount?: number;
  };
  highlights: ILandingHighlight[];
  /** the chain's current flyers, the main one first (Spar adds town catalogs) */
  flyers: IChainFlyer[];
  /** the brands with the most products at this chain (with a logo), for the
   *  slide's own ribbon */
  brands?: ILandingBrandRef[];
  /** how its prices compare with the other chains' (none with too few
   *  products compared) */
  priceLevel?: ILandingPriceLevel;
  /** its shelf prices that changed over the last week (none without two
   *  days of prices) */
  priceMoves?: ILandingPriceMoves;
}

/** a department's (or the whole chain's) price index: the chain's price over
 *  the other chains' median, averaged over the products compared; 0.92 = 8%
 *  below the market */
export interface ILandingPriceLevelDepartment {
  id: string;
  name: string;
  nameEn: string;
  nameSq?: string;
  index: number;
  productsCompared: number;
}

export interface ILandingPriceLevel {
  /** over every department with an index, weighted by products compared */
  index: number;
  productsCompared: number;
  /** every department with an index, most products compared first */
  departments: ILandingPriceLevelDepartment[];
}

/** shelf (regular, not promotion) prices that moved by more than 1% between
 *  two days of the chain's prices */
export interface ILandingPriceMoves {
  /** the earlier and the later day (YYYY-MM-DD) */
  since: string;
  day: string;
  /** products priced on both days */
  compared: number;
  down: number;
  up: number;
  /** the department with the most changes, if any changed */
  topDepartment?: { id: string; name: string; nameEn: string; nameSq?: string; down: number; up: number };
}

/** the hero's quick part (GET /landing/hero/chains): the tabs, logos and
 *  flyers and the all-brands ribbon, sent before the slower highlights */
export interface ILandingHeroChains {
  day?: string;
  slides: Pick<ILandingSlide, 'chain' | 'flyers'>[];
  brands: ILandingBrandRef[];
}

export interface ILandingHero {
  /** the day the stats and promotions are from (YYYY-MM-DD) */
  day?: string;
  slides: ILandingSlide[];
  /** the brands with the most products on the site (with a logo, not a
   *  chain's own label), for the ribbon under the hero */
  brands: ILandingBrandRef[];
}

export interface ILandingChainRef {
  id: string;
  slug: string;
  name: string;
  logoUrl?: string;
  /** light ink on transparency: show it on the dark logo plate */
  logoOnDark?: boolean;
}

/** one chain's price for a product that day (median across its stores) */
export interface ILandingOffer {
  chain: ILandingChainRef;
  price: number;
  /** on promotion: the median regular price */
  regularPrice?: number;
  discountPct?: number;
  /** the promotion names an old price the chain didn't really charge before
   *  it: what it names (`claimedPrice`, `claimedPct`), its usual price just
   *  before and the last day it charged that. `regularPrice` and
   *  `discountPct` are already against the usual price, and absent when the
   *  promotion is no cheaper */
  discountCheck?: { claimedPrice: number; claimedPct: number; usualPrice: number; usualUntil: string };
  /** a price the comparisons don't trust (far under the other chains, not a
   *  promotion, listed at far fewer of the chain's stores than in the last 30
   *  days): shown last, never "cheapest" */
  unconfirmed?: { stores: number; stores30d: number };
  /** second-class produce (the chain's "2 класа", "намалено", Zito's "Б"):
   *  its own row beside the chain's regular price, shown last, never
   *  "cheapest", outside the market average */
  secondClass?: boolean;
  /** stock near its best-before date (Vero's "(КРАТОК РОК)", Zegin's "ROK
   *  03.2027"), `until` the month ("2027-03") when the listing names one that
   *  isn't over: its own row too, treated like `secondClass` */
  shortDated?: { until?: string };
  /** stock the chain lists a second time at a cut price (Zito's "-50%",
   *  Spar's "-30%", Tinex's "50% НАМАЛУВАЊЕ", Stokomak's "акција …"): its own row too, treated like
   *  `secondClass`. A promotion is not this: that is `regularPrice` */
  reduced?: boolean;
  /** how many of the chain's stores list it today, of those with a price
   *  list today; absent for a chain with one list for every store (dm,
   *  Eurofarm) */
  availability?: { stores: number; of: number };
  /** the chain's store prices differ: 10th and 90th percentile, rounded,
   *  and 1-3 bars for how far apart (left out when every store has one price) */
  priceRange?: { low: number; high: number; level: 1 | 2 | 3 };
  /** produce only: the grade the chain's listings name (екстра, 1st, 2nd, 3rd class) */
  grade?: ProduceGradeEnum;
  /** the day the price is really from (YYYY-MM-DD), when the chain's list is
   *  more than 3 days old; product page only */
  listDate?: string;
}

/** a product priced at every chain that sells it that day: `chain` and the
 *  top-level price are its cheapest chain's (or, on a list filtered to one
 *  chain, that chain's) */
export interface ILandingCompareProduct extends ILandingProduct {
  chain: ILandingChainRef;
  /** chains selling this product that day (any price) */
  chainsSelling: number;
  /** every chain's price that day, cheapest first */
  offers: ILandingOffer[];
}

/** a promoted product on the home page's deals section: its cheapest chain
 *  (`chain`, first in `offers`) is running a promotion on it */
export type TLandingDeal = ILandingCompareProduct;

/** a department with deals today: a quick filter on the deals section */
export interface ILandingDealDepartment {
  id: string;
  name: string;
  nameEn: string;
  nameSq?: string;
  /** deals in it today, every page */
  total: number;
}

/** GET /landing/deals: the deals section's quick filters (departments with
 *  enough deals) and how many deals there are in all; the deals themselves
 *  come a page at a time from GET /landing/deals/page */
export interface ILandingDeals {
  day?: string;
  total: number;
  departments: ILandingDealDepartment[];
}

/** GET /landing/deals/page: one page of deals. Unfiltered ("All") the
 *  departments take turns, a deal from each; with `departmentId`, that
 *  department's deals. Both sold at the most chains first. */
export interface ILandingDealsPage {
  day?: string;
  items: TLandingDeal[];
  total: number;
  page: number;
  pageSize: number;
}

/** GET /landing/products: every comparable product that day, one page of
 *  them. Unfiltered: sold at the most chains first. With `chain`: products
 *  that chain sells, its promotions first, then where it's under the market
 *  price, then the rest. */
/** a department on the home brand section's chips */
export interface ILandingDepartmentRef {
  id: string;
  name: string;
  nameEn?: string;
  nameSq?: string;
}

/** a subcategory with the department it's in (both make its page's URL) */
export interface ILandingCategoryRef extends ILandingDepartmentRef {
  department: ILandingDepartmentRef;
}

/** GET /landing/brands: one page of the home brand section (brands with a
 *  logo, most released products first), optionally one department's; with
 *  `q`, every brand with a released product whose name or alias matches */
export interface ILandingBrandsPage {
  items: ILandingBrandRef[];
  total: number;
  page: number;
  pageSize: number;
  /** departments with at least two such brands, most brands first */
  departments: ILandingDepartmentRef[];
  /** with `chain`: how many of the chain's own labels the section has (0 hides the "Only at" chip) */
  ownBrandCount?: number;
}

/** one chain on the /chains page with its stores */
export interface IChainDirectoryItem {
  chain: ILandingChainRef & { websiteUrl?: string };
  /** its stores, by town then name (a chain priced nationally lists its map-only branches) */
  stores: IChainStore[];
  /** products it priced on the price day, and how many of them on promotion */
  productCount: number;
  promoCount: number;
  /** a few of its products at its own price: its promotions first (widely
   *  sold, then the deeper cut), then its most widely sold */
  products: ILandingProduct[];
}

/** GET /landing/chains: every enabled chain, most stores first */
export interface IChainDirectory {
  chains: IChainDirectoryItem[];
}

/** one row of the /products page: a department (or, inside one, a
 *  subcategory) with its most widely sold products */
export interface ILandingProductRow {
  category: ILandingDepartmentRef;
  /** every product in it on the price day */
  total: number;
  items: ILandingCompareProduct[];
  /** a department row's subcategories with products, biggest first (the
   *  row's own chips in "By category"); absent on subcategory rows */
  subcategories?: ILandingProductRowSubcategory[];
}

export interface ILandingProductRowSubcategory {
  category: ILandingDepartmentRef;
  total: number;
}

/** GET /landing/products/rows: every department as a row, or with
 *  `departmentId` that department's subcategories */
export interface ILandingProductRows {
  day?: string;
  department?: ILandingDepartmentRef;
  rows: ILandingProductRow[];
}

/** one brand on the /brands page */
export interface ILandingBrandDirectoryItem extends ILandingBrandRef {
  /** its products priced on the latest day */
  productCount: number;
  /** chains that priced at least one of them on the price day */
  chainCount: number;
  manufacturer?: { name: string; nameEn?: string };
  /** a few of its products, most widely sold first, with the lowest price
   *  any chain has them at on the price day */
  products: IBrandDirectoryProduct[];
}

export interface IBrandDirectoryProduct {
  goldProductId: string;
  name: string;
  nameEn?: string;
  imageUrl: string;
  /** the lowest first-class price across the chains, MKD */
  minPrice?: number;
}

/** GET /landing/brands/directory: every brand with a released product, most products first */
export interface ILandingBrandDirectory {
  items: ILandingBrandDirectoryItem[];
  total: number;
  page: number;
  pageSize: number;
  /** the filter chips: departments with brands, most brands first, each with its brand count */
  departments: (ILandingDepartmentRef & { brandCount: number })[];
}

/** one /brands "By category" row: a department and its brands with the
 *  most products there (each card's products and counts from it) */
export interface ILandingBrandRow {
  category: ILandingDepartmentRef;
  /** every brand with a product there */
  total: number;
  items: ILandingBrandDirectoryItem[];
}

/** GET /landing/brands/rows: every department with brands as a row, in the chips' order */
export interface ILandingBrandRows {
  rows: ILandingBrandRow[];
}

export interface ILandingProductsPage {
  day?: string;
  department?: { id: string; name: string; nameEn: string; nameSq?: string };
  chain?: ILandingChainRef;
  items: ILandingCompareProduct[];
  total: number;
  page: number;
  pageSize: number;
}

/** the product page's "Similar by" options (validation's SIMILAR_BY):
 *  - all: the other products in its subcategory
 *  - cheaper: a lower price per kg / l / piece (same unit; sizeless products
 *    against sizeless ones by price)
 *  - promo: on promotion at a chain today
 *  - other_brands: another brand family (this product has a brand)
 *  - healthier / less_processed / less_sugar: a better Nutri-Score grade, a
 *    lower NOVA group, at least 10% less sugar per 100 g/ml (Open Food Facts
 *    data on both products) */
export type TSimilarBy = 'all' | 'cheaper' | 'promo' | 'other_brands' | 'healthier' | 'less_processed' | 'less_sugar';

/** GET /landing/products/:id/similar/options: how many products each option
 *  finds today (0 = hide its chip) */
export interface IProductSimilarOptions {
  counts: Record<TSimilarBy, number>;
}

/** one store listing a product today, with its price there */
export interface IProductStore {
  id: string;
  name: string;
  address?: string;
  city?: string;
  lat?: number;
  lng?: number;
  /** geocoded from a neighbourhood or town, not a street: directions search by name instead */
  approximate: boolean;
  price: number;
  /** on promotion at that store: the regular price */
  regularPrice?: number;
}

/** a chain's stores listing a product today */
export interface IProductChainStores {
  chain: ILandingChainRef;
  /** the chain's stores with a price list today */
  of: number;
  /** one price list for every store (dm, Eurofarm): no store list, sold at all */
  oneList: boolean;
  /** by town, then name; empty when `oneList` */
  stores: IProductStore[];
}

/** the product page's store availability (hovering a chain's indicator):
 *  every chain listing it today, cheapest first */
export interface IProductStoreAvailability {
  day?: string;
  /** each chain's regular price only */
  chains: IProductChainStores[];
  /** the stores of the rows shown apart (second-class, short-dated, reduced) */
  asides?: IProductAsideStores[];
}

/** one offer row shown apart, by the same marks as its `ILandingOffer` */
export interface IProductAsideStores extends IProductChainStores {
  secondClass: boolean;
  shortDated: boolean;
  reduced: boolean;
}

/** a produce listing's grade, from the chain's own text (raw_products.produce_grade) */
export enum ProduceGradeEnum {
  Extra = 0,
  First = 1,
  Second = 2,
  Third = 3,
}

/** how a product's lowest price today compares with its last days */
export enum PriceVerdictEnum {
  /** the lowest of the days, and under the usual price */
  Lowest = 'lowest',
  Good = 'good',
  Usual = 'usual',
  High = 'high',
}

export enum PriceRecordEnum {
  Lowest = 'lowest',
  Highest = 'highest',
}

/** today's lowest price is the lowest or the highest of a longer time: the
 *  longest one it holds for, never for a price that hasn't moved */
export interface IPriceRecord {
  kind: PriceRecordEnum;
  /** 1 (30 days), 2, 3, 6 or 12; absent with `since` */
  months?: number;
  /** the archive's first day, when it holds for everything we have */
  since?: string;
  /** the median day of that time */
  usual: number;
}

/** "Is this a good price?": the lowest price at any chain, day by day */
export interface IProductPriceCheck {
  day: string;
  /** the days looked at, `day` included */
  days: number;
  /** today's lowest price, the same as the page's cheapest offer */
  price: number;
  low: number;
  high: number;
  /** the median day */
  usual: number;
  verdict: PriceVerdictEnum;
  record?: IPriceRecord;
}

/** no `check` when there isn't enough price history to say */
export interface IProductPriceCheckResult {
  check?: IProductPriceCheck;
}

/** days in a row at one price, both ends included */
export interface IPriceHistoryStep {
  price: number;
  from: string;
  to: string;
}

/** the product page's price graph: each chain's price over time, today's
 *  cheapest chain first, chains not selling it today last */
export interface IProductPriceHistory {
  /** today's price day; null before any prices are in */
  day: string | null;
  chains: { chain: ILandingChainRef; steps: IPriceHistoryStep[] }[];
}

/** the cards' price checks by product id; one with no answer is left out */
export interface IProductPriceChecks {
  checks: Record<string, IProductPriceCheck>;
}
