import { AdminCollectionViewEnum } from '@smetka/shared-types';

export const COLLECTION_PRODUCTS_PAGE_SIZE = 50;

/** the quick filters: one view at a time (the first ticked wins) */
export const COLLECTION_VIEW_FILTERS = [
  { key: AdminCollectionViewEnum.Added, label: 'Added by hand' },
  { key: AdminCollectionViewEnum.Removed, label: 'Taken out' },
  { key: AdminCollectionViewEnum.All, label: 'Any product (to add)' },
];
