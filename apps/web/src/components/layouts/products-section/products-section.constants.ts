// the quick filter that shows every department
export const ALL_FILTER_ID = 'all';

// the section's two tabs: this week's promotions, or every product
export enum ProductsTabEnum {
  Promotions = 'promotions',
  All = 'all',
}

export const PRODUCTS_TABS = [ProductsTabEnum.Promotions, ProductsTabEnum.All] as const;
