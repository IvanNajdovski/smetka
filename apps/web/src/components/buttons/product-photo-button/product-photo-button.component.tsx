'use client';

import { useTranslations } from 'next-intl';
import { PhotoIcon } from '@heroicons/react/24/outline';

import { useModal } from '@/context/modal/useModal.hook';
import { ModalTypeEnum } from '@/context/modal/Modal.context.types';
import { resolveThumbUrl } from '@/utils/helpers/asset-url.helpers';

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
        <PhotoIcon aria-hidden className="size-full p-2.5 text-slate" />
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
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={resolveThumbUrl(imageUrl)} alt="" className="size-full object-contain mix-blend-multiply" />
    </button>
  );
};
