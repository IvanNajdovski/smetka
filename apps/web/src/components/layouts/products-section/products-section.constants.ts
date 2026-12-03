// the quick filter that shows every department
export const ALL_FILTER_ID = 'all';

// the section's tabs: this week's promotions, products new to the market
// (first listed at any chain in the last 30 days), or every product
export enum ProductsTabEnum {
  Promotions = 'promotions',
  New = 'new',
  All = 'all',
}

export const PRODUCTS_TABS = [ProductsTabEnum.Promotions, ProductsTabEnum.New, ProductsTabEnum.All] as const;

/** the footer's "Products and promotions" link: the section's id, so the
 *  page scrolls to it, and the event that switches it to the Promotions tab
 *  with every department (a hash change from a same-page Link fires no
 *  hashchange in Next, so the link sends this too) */
export const PRODUCTS_PROMOTIONS_HASH = 'todays-promotions';
export const SHOW_PROMOTIONS_EVENT = 'smetka:show-promotions';
