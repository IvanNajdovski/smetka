'use client';

import { useRef, useState } from 'react';

import type { IGoldProductImage } from '@smetka/shared-types';

import {
  useDecideImageSuggestionMutation,
  useDeleteGoldImageMutation,
  useUploadGoldImageMutation,
} from '@/api/queries/admin/admin.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { BaseInput } from '@/components/inputs/base-input/base-input.component';
import { ImagePreviewModal } from '@/components/modals/image-preview-modal/image-preview-modal.component';
import { resolveAssetUrl, resolveThumbUrl } from '@/utils/helpers/asset-url.helpers';
import { isValidSourceInput, sourceHost, toSourceUrl } from '@/utils/helpers/source-url.helpers';

import type { IImageSuggestionCardProps, TSuggestionDecision } from './image-suggestion-card.types';

// One gold product with the images a search found but nobody confirmed.
// The files are local until accepted; accepting stores one as a product
// image (and its R2 copy), rejecting deletes it. "Upload instead" stores a
// file the admin picks as a product image and rejects that suggestion;
// "Upload images" adds one or more without touching the suggestions. The product's
// current images (accepted ones included) each have a Remove button.
// Clicking a picture opens it full size. "Source page" is the page the
// uploaded files came from, stored with them (gold_product_images.source_url).
export const ImageSuggestionCard = ({ item, onResolved }: IImageSuggestionCardProps) => {
  const decide = useDecideImageSuggestionMutation();
  const upload = useUploadGoldImageMutation();
  const remove = useDeleteGoldImageMutation();

  const fileRef = useRef<HTMLInputElement>(null);

  const [decided, setDecided] = useState<Record<string, TSuggestionDecision>>({});
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [currentImages, setCurrentImages] = useState<IGoldProductImage[]>(item.currentImages);
  const [replacing, setReplacing] = useState<string | null>(null);
  const [sourceInput, setSourceInput] = useState('');

  const imageCount = currentImages.length;
  const busy = decide.isPending || upload.isPending || remove.isPending;
  const sourceValid = isValidSourceInput(sourceInput);

  const settle = (id: string, accept: boolean, primary = false) => {
    setError(null);
    decide.mutate(
      { id, body: { accept, primary } },
      {
        onSuccess: (result) => {
          setCurrentImages(result.images);
          const next = { ...decided, [id]: accept ? ('accepted' as const) : ('rejected' as const) };
          setDecided(next);
          if (item.suggestions.every((s) => next[s.id])) {
            onResolved(item.goldProductId);
          }
        },
        onError: (e) => setError(e instanceof Error ? e.message : 'Could not save'),
      },
    );
  };

  const removeImage = (imageId: string) => {
    setError(null);
    remove.mutate(
      { productId: item.goldProductId, imageId },
      {
        onSuccess: (product) => setCurrentImages(product.images ?? []),
        onError: (e) => setError(e instanceof Error ? e.message : 'Could not remove'),
      },
    );
  };

  // the picker opens for one suggestion (rejected once the upload lands) or none
  const pickFile = (suggestionId: string | null) => {
    setReplacing(suggestionId);
    if (fileRef.current) {
      fileRef.current.multiple = suggestionId === null;
      fileRef.current.click();
    }
  };

  // several files at once for "Upload image"; one for "Upload instead"
  const uploadFiles = async (picked: FileList | null) => {
    const files = Array.from(picked ?? []);
    if (fileRef.current) fileRef.current.value = '';
    const replacingId = replacing;
    if (files.length === 0) {
      setReplacing(null);
      return;
    }
    setError(null);
    let uploaded = false;
    for (const file of replacingId ? files.slice(0, 1) : files) {
      try {
        const product = await upload.mutateAsync({
          productId: item.goldProductId,
          file,
          sourceUrl: toSourceUrl(sourceInput),
        });
        setCurrentImages(product.images ?? []);
        uploaded = true;
      } catch (e) {
        setError(`${file.name}: ${e instanceof Error ? e.message : 'could not upload'}`);
      }
    }
    setReplacing(null);
    if (uploaded) setSourceInput('');
    if (uploaded && replacingId) settle(replacingId, false);
  };

  return (
    <div className="rounded-lg border border-line bg-surface p-4 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="min-w-0">
          <div className="font-medium text-foreground">{item.goldName}</div>
          {item.goldNameEn ? <div className="text-xs text-slate">{item.goldNameEn}</div> : null}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate">
            {item.chainCount} chains · {imageCount} {imageCount === 1 ? 'image' : 'images'}
          </span>
          <ActionButton size="sm" variant="neutral" disabled={busy || !sourceValid} onClick={() => pickFile(null)}>
            {upload.isPending && !replacing ? 'Uploading…' : 'Upload images'}
          </ActionButton>
        </div>
      </div>

      <div className="mt-2 max-w-md">
        <BaseInput
          value={sourceInput}
          onChange={(e) => setSourceInput(e.target.value)}
          placeholder="Source page of the upload (optional), https://…"
          aria-label="Source page of the uploaded images"
        />
        {!sourceValid ? <p className="mt-1 text-xs text-danger">Use a full http(s) link, or leave it empty.</p> : null}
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
        onChange={(e) => void uploadFiles(e.target.files)}
      />

      {currentImages.length > 0 ? (
        <ul className="mt-3 flex flex-wrap gap-2">
          {currentImages.map((image, index) => (
            <li key={image.id} className="w-16 text-[11px] text-slate">
              <button
                type="button"
                onClick={() => setPreview(image.url)}
                className={`h-16 w-16 rounded-lg border ${index === 0 ? 'border-teal' : 'border-line'}`}
                aria-label="Preview image"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- external/uploaded URLs, not a static asset */}
                <img src={resolveThumbUrl(image.url)} alt="current" className="h-full w-full object-contain" />
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => removeImage(image.id)}
                className="mt-0.5 w-full text-center underline hover:text-danger disabled:opacity-50"
              >
                Remove
              </button>
              {image.sourceUrl ? (
                <a
                  href={image.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="block truncate text-center hover:text-foreground"
                  title={image.sourceUrl}
                >
                  {sourceHost(image.sourceUrl)}
                </a>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {item.suggestions.map((s) => {
          const state = decided[s.id];
          return (
            <div
              key={s.id}
              className={`flex flex-col gap-2 rounded-lg border p-2 ${
                state === 'accepted' ? 'border-teal' : state === 'rejected' ? 'border-line opacity-40' : 'border-line'
              }`}
            >
              <button type="button" onClick={() => setPreview(s.fileUrl)} className="h-40 w-full">
                {/* eslint-disable-next-line @next/next/no-img-element -- local suggestion file, not a static asset */}
                <img src={resolveAssetUrl(s.fileUrl)} alt={item.goldName} className="h-full w-full object-contain" />
              </button>
              <a
                href={s.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="truncate text-xs text-slate underline hover:text-foreground"
              >
                {sourceHost(s.sourceUrl)}
              </a>
              {s.note ? <p className="text-xs text-ink-2">{s.note}</p> : null}
              {state ? (
                <p className={`text-xs ${state === 'accepted' ? 'text-teal' : 'text-slate'}`}>{state}</p>
              ) : (
                <div className="flex flex-wrap gap-1">
                  <ActionButton
                    size="sm"
                    variant="approve"
                    disabled={busy}
                    onClick={() => settle(s.id, true)}
                  >
                    Accept
                  </ActionButton>
                  {imageCount > 0 ? (
                    <ActionButton
                      size="sm"
                      variant="neutral"
                      disabled={busy}
                      onClick={() => settle(s.id, true, true)}
                    >
                      As main
                    </ActionButton>
                  ) : null}
                  <ActionButton
                    size="sm"
                    variant="reject"
                    disabled={busy}
                    onClick={() => settle(s.id, false)}
                  >
                    Reject
                  </ActionButton>
                  <ActionButton size="sm" variant="neutral" disabled={busy || !sourceValid} onClick={() => pickFile(s.id)}>
                    {upload.isPending && replacing === s.id ? 'Uploading…' : 'Upload instead'}
                  </ActionButton>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {error ? <p className="mt-2 text-xs text-danger">{error}</p> : null}
      <ImagePreviewModal url={preview} alt={item.goldName} onClose={() => setPreview(null)} />
    </div>
  );
};
