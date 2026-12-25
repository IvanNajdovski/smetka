export interface IReceiptPhotoStripProps {
  /** the photos' files, top of the receipt first */
  uris: string[];
  /** the photo being taken again, outlined */
  activeIndex?: number;
  onOpen: (index: number) => void;
}
