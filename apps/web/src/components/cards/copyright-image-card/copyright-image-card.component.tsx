'use client';

import { useRef, useState } from 'react';

import type { IGoldProductImage } from '@smetka/shared-types';

import {
  useDeleteGoldImageMutation,
  useFlagGoldImageMutation,
  useReplaceGoldImageMutation,
} from '@/api/queries/admin/admin.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { BaseInput } from '@/components/inputs/base-input/base-input.component';
import { ImagePreviewModal } from '@/components/modals/image-preview-modal/image-preview-modal.component';
import { resolveAssetUrl, resolveThumbUrl } from '@/utils/helpers/asset-url.helpers';
import { isValidSourceInput, sourceHost, toSourceUrl } from '@/utils/helpers/source-url.helpers';

import type { ICopyrightImageCardProps } from './copyright-image-card.types';

// One gold product with images staged for replacing (copyright doubt,
// watermark, another shop's logo). Each staged image can be replaced by an
// upload (it takes the same place, so a primary stays primary, and the old
// file is deleted), removed, or kept: keeping clears the flag and stores
// the "Source page" typed for it. The source box also goes with a
// replacement. The product's other images show for context.
export const CopyrightImageCard = ({ item, onResolved }: ICopyrightImageCardProps) => {
  const replace = useReplaceGoldImageMutation();
  const flag = useFlagGoldImageMutation();
  const remove = useDeleteGoldImageMutation();

  const fileRef = useRef<HTMLInputElement>(null);

  const [images, setImages] = useState<IGoldProductImage[]>(item.currentImages);
  const [sources, setSources] = useState<Record<string, string>>({});
  const [replacing, setReplacing] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const busy = replace.isPending || flag.isPending || remove.isPending;
  const staged = images.filter((i) => i.replaceReason);

  const sourceOf = (imageId: string) => sources[imageId] ?? '';

  const apply = (next: IGoldProductImage[]) => {
    setImages(next);
    if (!next.some((i) => i.replaceReason)) onResolved(item.goldProductId);
  };

  const fail = (e: unknown) => setError(e instanceof Error ? e.message : 'Could not save');

  const pickFile = (imageId: string) => {
    setReplacing(imageId);
    fileRef.current?.click();
  };

  const uploadReplacement = (files: FileList | null) => {
    const file = files?.[0];
    if (fileRef.current) fileRef.current.value = '';
    const imageId = replacing;
    setReplacing(null);
    if (!file || !imageId) return;
    setError(null);
    replace.mutate(
      { productId: item.goldProductId, imageId, file, sourceUrl: toSourceUrl(sourceOf(imageId)) },
      { onSuccess: (product) => apply(product.images ?? []), onError: fail },
    );
  };

  const keep = (imageId: string) => {
    setError(null);
    flag.mutate(
      { productId: item.goldProductId, imageId, body: { replaceReason: null, sourceUrl: toSourceUrl(sourceOf(imageId)) } },
      { onSuccess: (product) => apply(product.images ?? []), onError: fail },
    );
  };

  const removeImage = (imageId: string) => {
    setError(null);
    remove.mutate(
      { productId: item.goldProductId, imageId },
      { onSuccess: (product) => apply(product.images ?? []), onError: fail },
    );
  };

  return (
    <div className="rounded-lg border border-line bg-surface p-4 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="min-w-0">
          <div className="font-medium text-foreground">{item.goldName}</div>
          {item.goldNameEn ? <div className="text-xs text-slate">{item.goldNameEn}</div> : null}
        </div>
        <span className="text-xs text-slate">
          {item.chainCount} chains · {images.length} {images.length === 1 ? 'image' : 'images'} · {staged.length} to replace
        </span>
      </div>

      <ul className="mt-2 space-y-0.5 text-xs text-ink-2">
        {item.listings.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>

      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif,image/gif,image/jxl,.jxl"
        className="hidden"
        onChange={(e) => uploadReplacement(e.target.files)}
      />

      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {staged.map((image) => {
          const sourceValid = isValidSourceInput(sourceOf(image.id));
          return (
            <div key={image.id} className="flex flex-col gap-2 rounded-lg border border-danger p-2">
              <button type="button" onClick={() => setPreview(image.url)} className="h-40 w-full" aria-label="Preview image">
                {/* eslint-disable-next-line @next/next/no-img-element -- uploaded or external URL, not a static asset */}
                <img src={resolveAssetUrl(image.url)} alt={item.goldName} className="h-full w-full object-contain" />
              </button>
              <p className="text-xs text-danger">
                {image.position === 0 ? 'Primary · ' : ''}
                {image.replaceReason}
              </p>
              {image.sourceUrl ? (
                <a href={image.sourceUrl} target="_blank" rel="noreferrer" className="truncate text-xs text-slate underline">
                  {sourceHost(image.sourceUrl)}
                </a>
              ) : (
                <p className="text-xs text-slate">source unknown</p>
              )}
              <BaseInput
                value={sourceOf(image.id)}
                onChange={(e) => setSources((prev) => ({ ...prev, [image.id]: e.target.value }))}
                placeholder="Source page, https://…"
                aria-label="Source page of the replacement or of this image"
              />
              {!sourceValid ? <p className="text-xs text-danger">Use a full http(s) link, or leave it empty.</p> : null}
              <div className="flex flex-wrap gap-1">
                <ActionButton size="sm" variant="approve" disabled={busy || !sourceValid} onClick={() => pickFile(image.id)}>
                  {replace.isPending && replacing === image.id ? 'Uploading…' : 'Replace'}
                </ActionButton>
                <ActionButton size="sm" variant="reject" disabled={busy} onClick={() => removeImage(image.id)}>
                  Remove
                </ActionButton>
                <ActionButton
                  size="sm"
                  variant="neutral"
                  disabled={busy || !sourceValid || sourceOf(image.id).trim() === ''}
                  onClick={() => keep(image.id)}
                >
                  Keep, source is fine
                </ActionButton>
              </div>
            </div>
          );
        })}
      </div>

      {images.some((i) => !i.replaceReason) ? (
        <div className="mt-3">
          <p className="text-xs text-slate">Other images of this product</p>
          <ul className="mt-1 flex flex-wrap gap-2">
            {images
              .filter((i) => !i.replaceReason)
              .map((image) => (
                <li key={image.id} className="w-16 text-[11px] text-slate">
                  <button
                    type="button"
                    onClick={() => setPreview(image.url)}
                    className={`h-16 w-16 rounded-lg border ${image.position === 0 ? 'border-teal' : 'border-line'}`}
                    aria-label="Preview image"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- uploaded or external URL, not a static asset */}
                    <img src={resolveThumbUrl(image.url)} alt="" className="h-full w-full object-contain" />
                  </button>
                  <span className="block truncate text-center">
                    {image.sourceUrl ? sourceHost(image.sourceUrl) : image.source}
                  </span>
                </li>
              ))}
          </ul>
        </div>
      ) : null}

      {error ? <p className="mt-2 text-xs text-danger">{error}</p> : null}
      <ImagePreviewModal url={preview} alt={item.goldName} onClose={() => setPreview(null)} />
    </div>
  );
};
