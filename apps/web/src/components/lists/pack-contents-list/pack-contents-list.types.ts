import type { IProductPackItem, IProductPackRef } from '@smetka/shared-types';

export interface IPackContentsListProps {
  /** the pack's or set's contents lines, in the seller's order */
  items?: IProductPackItem[];
  /** a set (bundle or gift) is headed "What's in the set", a pack "What's in the pack" */
  setKind?: 'gift' | 'bundle';
  /** the packs this product is in */
  inPacks?: IProductPackRef[];
  /** the card around each block */
  sectionClassName: string;
  /** the small uppercase heading */
  labelClassName: string;
}
