// the shape a product list's loading placeholder takes
export enum ProductListSkeletonVariantEnum {
  /** the compare grid: 8 cards, the grid's own columns */
  Grid = 'grid',
  /** "By category": two rows, each a heading with "View all", its chip row and its cards */
  Rows = 'rows',
  /** one row's carousel (a subcategory chip loading) */
  Row = 'row',
}

// the chip pills' widths in a row's placeholder (tailwind classes), like real
// category names of mixed length
export const SKELETON_CHIP_WIDTHS = ['w-12', 'w-32', 'w-40', 'w-28', 'w-36', 'w-24', 'w-32'] as const;
