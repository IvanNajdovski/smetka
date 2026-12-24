'use client';

import { useTranslations } from 'next-intl';

import { ProductImage } from '@/components/indicators/product-image/product-image.component';
import { useModal } from '@/context/modal/useModal.hook';
import { ModalTypeEnum } from '@/context/modal/Modal.context.types';

import type { IProductPhotoButtonProps } from './product-photo-button.types';

// a list row's product thumbnail: clicking it opens the photo at full size
// (ImagePreviewModal) with the name linking to the product page. The
// standard for every row that shows a product photo next to its name.
export const ProductPhotoButton = ({ imageUrl, name, productId, className = 'size-12', isDimmed = false }: IProductPhotoButtonProps) => {
  const t = useTranslations('ImagePreview');
  const { openModal } = useModal();
  const tile = `${className} shrink-0 overflow-hidden rounded-control bg-photo ${isDimmed ? 'opacity-50 grayscale' : ''}`;

  if (!imageUrl) {
    return (
      <span className={tile}>
        <ProductImage />
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={() => openModal(ModalTypeEnum.ImagePreview, { imageUrl, title: name, productId })}
      aria-label={t('open', { name })}
      className={`${tile} cursor-zoom-in transition-shadow hover:ring-2 hover:ring-teal/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal`}
    >
      <ProductImage imageUrl={imageUrl} />
    </button>
  );
};
