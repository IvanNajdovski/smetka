/** the big chains: the only ones ranked against each other (user, 2026-11-20) and always given a slide; the tab order itself is paid places first, then random per request (heroSlideOrder) */
export const HERO_CHAIN_SLUGS = ['vero', 'kam', 'ramstore', 'stokomak', 'zito', 'spar', 'tinex'] as const;

/** departments a highlight may name, headline ones first (English names, as in categories.name_en) */
export const HIGHLIGHT_DEPARTMENTS_EN = [
  'Fruit & Vegetables',
  'Meat',
  'Dairy Products',
  'Bread & Bakery',
  'Fish & Seafood',
  'Beverages',
  'Sweets & Desserts',
  'Coffee & Tea',
  'Household & Cleaning Products',
  'Personal Care & Cosmetics',
] as const;

export const HIGHLIGHTS_PER_SLIDE = 2;

/** departments only the counting facts (cheapest_on, only_here, range) may
 *  name, for chains outside the hero whose range is mostly there (Amaro's
 *  drinks and tobacco, Viola's pharmacy shelf); not deal filters */
export const COUNT_FACT_DEPARTMENTS_EN = ['Alcoholic Beverages', 'Tobacco Products', 'Health'] as const;
/** a cheapest_on / only_here fact needs at least this many products */
export const MIN_PRODUCTS_FOR_COUNT_FACT = 5;
/** a range fact needs at least this many products in the department */
export const MIN_PRODUCTS_FOR_RANGE = 20;

/** a price row is second-class produce: a flagged listing (raw_products.second_class,
 *  migration 0072) on a Fruit & Vegetables gold product. Needs `r` (raw_products) and
 *  `l` (silver_products_gold_product) in scope. Such a row gets its own labelled offer,
 *  never "cheapest", outside the market median, and stays out of deals and the hero. */
export const SECOND_CLASS_OFFER_SQL = `(r.second_class and exists (
  select 1 from gold_products sc_g join categories sc_c on sc_c.id = sc_g.category_id
  join categories sc_d on sc_d.id = coalesce(sc_c.parent_id, sc_c.id)
  where sc_g.id = l.gold_product_id and sc_d.name_en = 'Fruit & Vegetables'))`;
/** products sent per highlight; the web shows 4 and "View more" opens the rest */
export const PRODUCTS_PER_HIGHLIGHT = 12;
/** an index at or under this is "below the market" */
export const BELOW_MARKET_INDEX = 0.98;
/** a "cheapest" claim needs at least this many chains with a price index */
export const MIN_CHAINS_FOR_CHEAPEST = 3;
/** fewer promoted products than this never makes a "most promotions" claim */
export const MIN_PROMOS_FOR_CLAIM = 10;
/** promos outside this discount band are usually data errors or tiny cuts */
export const PROMO_DISCOUNT_BAND = { min: 10, max: 70 } as const;
/** a "cheaper than the market" example needs this many chains selling it */
export const MIN_CHAINS_FOR_SAVER = 2;
/** below this share of the market price an example is more likely a data error */
export const MIN_SAVER_RATIO = 0.5;
/** a department needs this many deals to get a quick filter */
export const MIN_DEALS_FOR_FILTER = 4;
/** chains priced on a deal card (every chain selling it, in practice); the
 *  card shows 3 and expands to the rest */
export const OFFERS_PER_DEAL = 20;
/** brands on the all-brands ribbon (bottom of the home page) */
export const HERO_BRANDS = 30;
/** brands the home brand section can page through (2 at a time) */
export const SECTION_BRANDS = 60;
/** brands on a chain's own ribbon, in its hero slide */
export const CHAIN_BRANDS = 20;
export const HERO_CACHE_MS = 10 * 60 * 1000;
/** product list pages kept in the cache (department x chain x page, brand
 *  pages); a page is a few KB */
export const PRODUCT_CACHE_MAX_ENTRIES = 500;
/** the home page's first All products page, built at start (the web asks
 *  for 12, LANDING_PRODUCTS_PAGE_SIZE) */
export const LANDING_PRODUCTS_WARM_PAGE_SIZE = 12;

/** products in the brand page header showcase */
export const BRAND_SHOWCASE_SIZE = 5;
