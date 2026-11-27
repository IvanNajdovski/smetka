// the quick filter that shows every department
export const ALL_FILTER_ID = 'all';

// the section's two tabs: this week's promotions, or every product
export enum ProductsTabEnum {
  Promotions = 'promotions',
  All = 'all',
}

export const PRODUCTS_TABS = [ProductsTabEnum.Promotions, ProductsTabEnum.All] as const;

/** the footer's "Products and promotions" link: the section's id, so the
 *  page scrolls to it, and the event that switches it to the Promotions tab
 *  with every department (a hash change from a same-page Link fires no
 *  hashchange in Next, so the link sends this too) */
export const PRODUCTS_PROMOTIONS_HASH = 'todays-promotions';
export const SHOW_PROMOTIONS_EVENT = 'smetka:show-promotions';
