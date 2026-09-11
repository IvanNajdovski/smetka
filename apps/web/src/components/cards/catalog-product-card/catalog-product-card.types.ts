import type { IProductWithAliases } from '@smetka/shared-types';

export interface ICatalogProductCardProps {
  product: IProductWithAliases;
  selected: boolean;
  onToggleSelect: () => void;
}
