export interface IImageGalleryProps {
  /** image urls in display order; one shows a plain image */
  images: string[];
  alt: string;
  /** the photos link here (a card's product page); a swipe doesn't follow it */
  href?: string;
  /** full-size images instead of thumbnails (the product page) */
  full?: boolean;
  className?: string;
}
