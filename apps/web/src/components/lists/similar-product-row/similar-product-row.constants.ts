import type { TSimilarBy } from '@smetka/shared-types';

/** the chips after "All", in order; `label` options (Open Food Facts data)
 *  show only while PRODUCT_LABEL_ENABLED, and each needs `min` products */
export const SIMILAR_CHIPS: { by: Exclude<TSimilarBy, 'all'>; min: number; label?: boolean }[] = [
  { by: 'cheaper', min: 1 },
  { by: 'promo', min: 1 },
  { by: 'other_brands', min: 1 },
  { by: 'healthier', min: 2, label: true },
  { by: 'less_processed', min: 2, label: true },
  { by: 'less_sugar', min: 2, label: true },
];
