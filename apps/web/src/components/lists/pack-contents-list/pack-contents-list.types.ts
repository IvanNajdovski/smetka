import type { IProductPackItem, IProductPackRef } from '@smetka/shared-types';

export interface IPackContentsListProps {
  /** the pack's contents lines, in the seller's order */
  items?: IProductPackItem[];
  /** the packs this product is in */
  inPacks?: IProductPackRef[];
  /** the card around each block */
  sectionClassName: string;
  /** the small uppercase heading */
  labelClassName: string;
}
