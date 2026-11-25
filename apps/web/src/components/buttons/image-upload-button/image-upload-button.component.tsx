'use client';

import { useRef, useState } from 'react';

import { useUploadGoldImageMutation } from '@/api/queries/admin/admin.queries';

import { ErrorHelpers } from '@/utils/helpers/error.helpers';

import { IMAGE_UPLOAD_ACCEPT } from './image-upload-button.constants';
import type { IImageUploadButtonProps } from './image-upload-button.types';

// A "+" that uploads images to a gold product: click to pick files or drop
// them on it. Each file is added after the product's existing images (the
// first one stays primary); with none yet, the first upload becomes the
// primary. Source pages and ordering are on the product page.
export const ImageUploadButton = ({ productId, productName, hasImages }: IImageUploadButtonProps) => {
  const uploadMutation = useUploadGoldImageMutation();

  const fileRef = useRef<HTMLInputElement>(null);

  const [dragOver, setDragOver] = useState(false);

  const busy = uploadMutation.isPending;
  const error = uploadMutation.error ? ErrorHelpers.getApiErrorMessage(uploadMutation.error, 'Upload failed') : undefined;
  const label = hasImages ? `Add images to ${productName}` : `Upload an image for ${productName}`;

  const upload = (files: FileList | null) => {
    for (const file of Array.from(files ?? [])) uploadMutation.mutate({ productId, file });
    if (fileRef.current) fileRef.current.value = '';
  };

  return (
    <div className="flex flex-col items-start">
      <input
        ref={fileRef}
        type="file"
        accept={IMAGE_UPLOAD_ACCEPT}
        multiple
        className="hidden"
        onChange={(e) => upload(e.target.files)}
      />
      <button
        type="button"
        onClick={() => fileRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          upload(e.dataTransfer.files);
        }}
        disabled={busy}
        title={`${label} (click or drop files)`}
        aria-label={label}
        className={`flex h-10 w-10 items-center justify-center rounded-control border border-dashed text-base leading-none text-teal transition-colors disabled:opacity-50 ${
          dragOver ? 'border-teal bg-teal-soft' : 'border-line hover:border-teal'
        }`}
      >
        {busy ? '…' : '+'}
      </button>
      {error ? <span className="mt-0.5 max-w-24 text-[10px] leading-tight text-danger">{error}</span> : null}
    </div>
  );
};
