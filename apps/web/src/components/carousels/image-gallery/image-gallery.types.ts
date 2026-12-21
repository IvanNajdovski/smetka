export interface IImageGalleryProps {
  /** image urls in display order; one shows a plain image */
  images: string[];
  alt: string;
  /** what each photo shows, same order as `images` (the product page):
   *  the alt text of the photos after the first, which carries `alt` */
  alts?: (string | null)[];
  /** the photos link here (a card's product page); a swipe doesn't follow it */
  href?: string;
  /** called when the linked image is clicked (analytics) */
  onOpen?: () => void;
  /** full-size images instead of thumbnails (the product page) */
  full?: boolean;
  className?: string;
}
