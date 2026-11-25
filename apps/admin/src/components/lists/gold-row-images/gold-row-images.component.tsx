'use client';

import { useState } from 'react';

import type { IAdminGoldImage } from '@smetka/shared-types';

import { useDeleteGoldImageMutation } from '@/api/queries/admin/admin.queries';
import { ImageUploadButton } from '@/components/buttons/image-upload-button/image-upload-button.component';
import { ImagePreviewModal } from '@/components/modals/image-preview-modal/image-preview-modal.component';
import { resolveThumbUrl } from '@/utils/helpers/asset-url.helpers';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';

import type { IGoldRowImagesProps } from './gold-row-images.types';

// A gold list row's images: every thumbnail in display order (the first is
// the primary), then a "+" to upload more. A thumbnail opens the full image,
// with Remove (asked once more); the next image then becomes the primary.
export const GoldRowImages = ({ productId, productName, images }: IGoldRowImagesProps) => {
  const deleteMutation = useDeleteGoldImageMutation();

  const [open, setOpen] = useState<IAdminGoldImage | null>(null);

  const removeError = deleteMutation.error ? ErrorHelpers.getApiErrorMessage(deleteMutation.error, 'Could not remove the image') : undefined;

  const close = () => {
    setOpen(null);
    deleteMutation.reset();
  };

  const remove = () => {
    if (!open) return;
    deleteMutation.mutate({ productId, imageId: open.id }, { onSuccess: close });
  };

  return (
    <div className="flex max-w-56 flex-wrap items-start gap-1">
      {images.map((image, i) => (
        <button
          key={image.id}
          type="button"
          onClick={() => setOpen(image)}
          title={i === 0 ? 'Main image: open' : `Image ${i + 1}: open`}
          aria-label={`Open image ${i + 1} of ${productName}`}
          className={`h-10 w-10 rounded-control border transition-colors hover:border-teal ${i === 0 ? 'border-line' : 'border-transparent'}`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- R2 and API-served thumbnails, no next/image loader */}
          <img src={resolveThumbUrl(image.url)} alt="" className="h-full w-full rounded-control bg-photo object-contain mix-blend-multiply" />
        </button>
      ))}
      <ImageUploadButton productId={productId} productName={productName} hasImages={images.length > 0} />
      <ImagePreviewModal
        url={open?.url ?? null}
        alt={productName}
        onClose={close}
        onRemove={remove}
        removing={deleteMutation.isPending}
        removeError={removeError}
      />
    </div>
  );
};
