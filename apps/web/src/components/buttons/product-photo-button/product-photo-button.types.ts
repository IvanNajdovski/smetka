export interface IProductPhotoButtonProps {
  /** the stored photo URL; none shows the placeholder, not a button */
  imageUrl?: string | null;
  /** the product's name in the current language (label and modal title) */
  name: string;
  /** the product page the modal's title links to */
  productId?: string;
  /** size and shape of the tile, e.g. "size-12" */
  className?: string;
  /** greyed out (a product no chain sells today) */
  isDimmed?: boolean;
}
