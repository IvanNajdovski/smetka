export interface IProductImageProps {
  imageUrl?: string;
  /** empty where the name is beside the photo */
  alt?: string;
  /** the full-size photo instead of the thumbnail */
  full?: boolean;
  loading?: 'lazy';
  /** extra classes for the photo, not for the placeholder */
  className?: string;
}
