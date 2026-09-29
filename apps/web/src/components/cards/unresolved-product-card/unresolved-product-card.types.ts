import type { IUnresolvedProduct } from '@smetka/shared-types';

export interface IUnresolvedProductCardProps {
  product: IUnresolvedProduct;
  /** which axis this card resolves — matches the page's own `kind` filter,
   *  since a row can be undetermined on both but is only ever worked
   *  through one axis at a time (see CatalogAdminService.listUnresolvedProducts). */
  kind: 'brand' | 'saleType';
}
