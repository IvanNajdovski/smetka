/** openModal(ModalTypeEnum.ImagePreview, config): a product photo at full size */
export interface IImagePreviewModalConfig {
  /** the stored photo URL (resolved here, full size, not the thumbnail) */
  imageUrl: string;
  /** the product's name in the current language: the modal's title */
  title: string;
  /** the product page; the title links there when set */
  productId?: string;
}

export interface IImagePreviewModalProps {
  config: IImagePreviewModalConfig;
  onClose: () => void;
}
