import type { ICatalogCategoryCount } from '@smetka/shared-types';

export interface IBrandProductRowProps {
  brandId: string;
  /** the brand's display name, for labels */
  brandName: string;
  /** the brand's subcategories (chips); none shown for one or fewer */
  categories: ICatalogCategoryCount[];
}
