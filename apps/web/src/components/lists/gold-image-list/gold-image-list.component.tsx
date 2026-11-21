'use client';

import { useRef, useState } from 'react';

import {
  useAddGoldImageUrlMutation,
  useDeleteGoldImageMutation,
  useOrderGoldImagesMutation,
  useUploadGoldImageMutation,
} from '@/api/queries/admin/admin.queries';

import { BaseInput } from '@/components/inputs/base-input/base-input.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { ImagePreviewModal } from '@/components/modals/image-preview-modal/image-preview-modal.component';
import { resolveThumbUrl } from '@/utils/helpers/asset-url.helpers';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';

import { moveId, toFront } from './gold-image-list.helpers';
import type { IGoldImageListProps } from './gold-image-list.types';

// A gold product's images in display order: the first is the primary
// (gold_products.image_url). Each can be moved, made primary or removed;
// new ones are uploaded (re-encoded to webp by the API) or added by URL.
export const GoldImageList = ({ productId, images }: IGoldImageListProps) => {
  const uploadMutation = useUploadGoldImageMutation();
  const addUrlMutation = useAddGoldImageUrlMutation();
  const orderMutation = useOrderGoldImagesMutation();
  const deleteMutation = useDeleteGoldImageMutation();

  const fileRef = useRef<HTMLInputElement>(null);

  const [addingUrl, setAddingUrl] = useState(false);
  const [url, setUrl] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const ids = images.map((i) => i.id);
  const busy = uploadMutation.isPending || addUrlMutation.isPending || orderMutation.isPending || deleteMutation.isPending;
  const error = uploadMutation.error ?? addUrlMutation.error ?? orderMutation.error ?? deleteMutation.error;

  const reorder = (imageIds: string[]) => orderMutation.mutate({ productId, body: { imageIds } });

  const upload = (files: FileList | null) => {
    for (const file of Array.from(files ?? [])) {
      uploadMutation.mutate({ productId, file });
    }
    if (fileRef.current) fileRef.current.value = '';
  };

  const addUrl = () =>
    addUrlMutation.mutate(
      { productId, body: { url: url.trim() } },
      {
        onSuccess: () => {
          setUrl('');
          setAddingUrl(false);
        },
      },
    );

  return (
    <div className="mt-2 border-t border-line pt-2">
      <ImagePreviewModal url={previewUrl} onClose={() => setPreviewUrl(null)} />
      {images.length > 0 ? (
        <ul className="flex flex-wrap gap-2">
          {images.map((image, index) => (
            <li key={image.id} className="w-24 text-[11px] text-slate">
              <button type="button" onClick={() => setPreviewUrl(image.url)} className="block cursor-zoom-in" aria-label="Preview image">
                {/* eslint-disable-next-line @next/next/no-img-element -- external and API-served images, no next/image loader */}
                <img
                  src={resolveThumbUrl(image.url)}
                  alt=""
                  className={`h-24 w-24 rounded-lg border object-contain ${index === 0 ? 'border-teal' : 'border-line'}`}
                />
              </button>
              <div className="mt-1 flex items-center justify-between gap-1">
                <span>{index === 0 ? 'primary' : image.source}</span>
                <button
                  type="button"
                  onClick={() => deleteMutation.mutate({ productId, imageId: image.id })}
                  disabled={busy}
                  className="text-danger hover:underline disabled:opacity-50"
                  aria-label="Remove image"
                >
                  ✕
                </button>
              </div>
              {images.length > 1 ? (
                <div className="flex items-center justify-between gap-1">
                  <button
                    type="button"
                    onClick={() => reorder(moveId(ids, index, -1))}
                    disabled={busy || index === 0}
                    className="hover:text-foreground disabled:opacity-30"
                    aria-label="Move left"
                  >
                    ←
                  </button>
                  {index > 0 ? (
                    <button
                      type="button"
                      onClick={() => reorder(toFront(ids, index))}
                      disabled={busy}
                      className="text-teal hover:underline disabled:opacity-50"
                    >
                      make primary
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => reorder(moveId(ids, index, 1))}
                    disabled={busy || index === images.length - 1}
                    className="hover:text-foreground disabled:opacity-30"
                    aria-label="Move right"
                  >
                    →
                  </button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <span className="text-xs text-slate">No images</span>
      )}

      {addingUrl ? (
        <div className="mt-2 flex gap-2">
          <BaseInput
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://…"
            aria-label="Image URL"
          />
          <button
            type="button"
            onClick={addUrl}
            disabled={busy || !/^https?:\/\//i.test(url.trim())}
            className="shrink-0 text-xs text-teal hover:underline disabled:opacity-50"
          >
            Add
          </button>
        </div>
      ) : null}

      {error ? (
        <div className="mt-2">
          <FormBanner tone="error">{ErrorHelpers.getApiErrorMessage(error, 'Image change failed — try again.')}</FormBanner>
        </div>
      ) : null}

      <div className="mt-1.5 flex gap-3 text-xs">
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/avif,image/gif,image/jxl,.jxl"
          multiple
          className="hidden"
          onChange={(e) => upload(e.target.files)}
        />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={busy}
          className="text-teal hover:underline disabled:opacity-50"
        >
          {uploadMutation.isPending ? 'Uploading…' : '+ Upload images'}
        </button>
        <button type="button" onClick={() => setAddingUrl((v) => !v)} className="text-teal hover:underline">
          {addingUrl ? 'Cancel' : '+ Image URL'}
        </button>
      </div>
    </div>
  );
};
