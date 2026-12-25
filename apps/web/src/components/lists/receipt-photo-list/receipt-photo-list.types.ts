export interface IReceiptPhotoItem {
  id: string;
  file: File;
  /** object URL of `file` for the thumbnail; whoever made it revokes it */
  url: string;
}

export interface IReceiptPhotoListProps {
  photos: IReceiptPhotoItem[];
  onRemove: (id: string) => void;
}
