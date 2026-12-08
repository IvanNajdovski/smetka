// how a product list is shown: a row per category, or every product in one grid
export enum ProductViewModeEnum {
  Categories = 'categories',
  All = 'all',
}

export const PRODUCT_VIEW_MODES = [ProductViewModeEnum.Categories, ProductViewModeEnum.All] as const;
