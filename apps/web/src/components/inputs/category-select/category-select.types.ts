import type { ICategoryTreeNode } from '@smetka/shared-types';

export interface ICategorySelectValue {
  categoryId: string | undefined;
  /** admin-picked subset of categoryId's subcategories (multiselect) — see
   *  CatalogAdminService.listProducts's subcategoryIds param. Empty means
   *  "all subcategories of categoryId," not "none." */
  subcategoryIds: string[];
}

export interface ICategorySelectProps {
  categories: ICategoryTreeNode[];
  value: ICategorySelectValue;
  onChange: (value: ICategorySelectValue) => void;
}
