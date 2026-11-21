/** the big chains: they lead the tabs in this order and are the only ones ranked against each other (user, 2026-11-20); every other enabled chain follows */
export const HERO_CHAIN_SLUGS = ['vero', 'kam', 'ramstore', 'stokomak', 'zito', 'spar'] as const;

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

export const HIGHLIGHTS_PER_SLIDE = 3;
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
/** brands on the hero's logo ribbon */
export const HERO_BRANDS = 30;
export const HERO_CACHE_MS = 10 * 60 * 1000;
