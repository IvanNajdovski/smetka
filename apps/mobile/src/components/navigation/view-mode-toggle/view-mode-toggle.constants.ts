// how a product list is shown (apps/web's): a part per category, or every product
export enum ProductViewModeEnum {
  Categories = 'categories',
  All = 'all',
}

export const PRODUCT_VIEW_MODES = [ProductViewModeEnum.Categories, ProductViewModeEnum.All] as const;
