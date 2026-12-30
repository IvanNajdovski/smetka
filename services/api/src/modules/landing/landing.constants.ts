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
/** "New" (products(), `fresh`): a product a chain first listed within this
 *  many days is new there; new to the market when no chain listed it earlier */
export const NEW_PRODUCT_DAYS = 30;
/** a chain's first days in the archive list everything it sells: listings
 *  first seen before its first day + this many days never count as new */
export const NEW_PRODUCT_CHAIN_TRUST_DAYS = 14;
/** product list pages kept in the cache (department x chain x page, brand
 *  pages); a page is a few KB */
export const PRODUCT_CACHE_MAX_ENTRIES = 500;
/** the home page's first All products page, built at start (the web asks
 *  for 12, LANDING_PRODUCTS_PAGE_SIZE) */
export const LANDING_PRODUCTS_WARM_PAGE_SIZE = 12;

/** products in the brand page header showcase */
export const BRAND_SHOWCASE_SIZE = 5;

/** products on each /products row */
export const PRODUCT_ROW_SIZE = 12;
/** products on each /chains card */
export const CHAIN_DIRECTORY_PRODUCTS = 10;
/** product thumbnails on each /brands card */
export const BRAND_DIRECTORY_PRODUCTS = 4;
// /brands "By category": the brands on each department's row (most products there first)
export const BRAND_ROW_SIZE = 8;
// how many departments' rows are built at once (each is a directory query)
export const BRAND_ROWS_PARALLEL = 4;

/** price-spread bars: below the first share between the 10th and 90th
 *  percentile store price is 1 bar, below the second 2, above it 3 */
export const PRICE_RANGE_LEVELS = [0.05, 0.15] as const;

/** the slide's price level needs this many products compared over all
 *  departments (every department with an index is sent; the web shows the
 *  first few and a toggle for the rest) */
export const PRICE_LEVEL_MIN_COMPARED = 100;
/** a shelf price "moved" when it changed by more than this share (median
 *  prices over stores wobble by a few denars) */
export const PRICE_MOVE_MIN_SHARE = 0.01;
/** the week's price moves need this many products priced on both days */
export const PRICE_MOVES_MIN_COMPARED = 100;

/** "Is this a good price?" looks at this many days, today included */
export const PRICE_CHECK_DAYS = 30;
/** a chain counts only with a price on this share of the days looked at (its
 *  archive has days missing), or a chain just added would make a "lowest" */
export const PRICE_CHECK_MIN_COVERAGE = 0.8;
/** "Lowest / highest in N months": the days each one looks at, today included */
export const PRICE_RECORD_MONTHS = [
  { months: 1, days: PRICE_CHECK_DAYS },
  { months: 2, days: 61 },
  { months: 3, days: 91 },
  { months: 6, days: 182 },
  { months: 12, days: 365 },
];
/** the price archive's first day (price_history.py's HISTORY_START) */
export const PRICE_HISTORY_START = '2026-08-28';
/** the price graph carries a chain's price over this many days without a list;
 *  a longer gap stays a gap, unless the price is the same on both sides */
export const PRICE_HISTORY_MAX_GAP_DAYS = 14;
/** within this share of the usual price it's the usual price */
export const PRICE_CHECK_MIN_SHARE = 0.03;
/** products whose answer is kept in memory */
export const PRICE_CHECK_CACHE_MAX = 20_000;
/** and for how long: a day's prices are filled in once or twice */
export const PRICE_CHECK_CACHE_MS = 60 * 60 * 1000;

// Diet facts, ingredients and nutrition on GET /landing/products/:id: not
// read or sent while false, so a feature no app shows can't be copied out of
// the API or the page's HTML. Turn on together with apps/web's and
// apps/mobile's PRODUCT_LABEL_ENABLED (features.constants.ts).
export const PRODUCT_LABEL_ENABLED: boolean = false;
