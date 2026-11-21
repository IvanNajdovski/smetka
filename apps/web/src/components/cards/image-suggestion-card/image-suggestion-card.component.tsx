'use client';

import { useMemo, useRef, useState } from 'react';

import { useDecideImageSuggestionMutation, useUploadGoldImageMutation } from '@/api/queries/admin/admin.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { ImagePreviewModal } from '@/components/modals/image-preview-modal/image-preview-modal.component';
import { resolveAssetUrl, resolveThumbUrl } from '@/utils/helpers/asset-url.helpers';

import { sourceHost } from './image-suggestion-card.helpers';
import type { IImageSuggestionCardProps, TSuggestionDecision } from './image-suggestion-card.types';

// One gold product with the images a search found but nobody confirmed.
// The files are local until accepted; accepting stores one as a product
// image (and its R2 copy), rejecting deletes it. "Upload instead" stores a
// file the admin picks as a product image and rejects that suggestion;
// "Upload image" adds one without touching the suggestions. Clicking a
// picture opens it full size.
export const ImageSuggestionCard = ({ item, onResolved }: IImageSuggestionCardProps) => {
  const decide = useDecideImageSuggestionMutation();
  const upload = useUploadGoldImageMutation();

  const fileRef = useRef<HTMLInputElement>(null);

  const [decided, setDecided] = useState<Record<string, TSuggestionDecision>>({});
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [currentImages, setCurrentImages] = useState<string[]>(item.currentImages);
  const [replacing, setReplacing] = useState<string | null>(null);

  const acceptedCount = useMemo(() => Object.values(decided).filter((d) => d === 'accepted').length, [decided]);
  const imageCount = currentImages.length + acceptedCount;
  const busy = decide.isPending || upload.isPending;

  const settle = (id: string, accept: boolean, primary = false) => {
    setError(null);
    decide.mutate(
      { id, body: { accept, primary } },
      {
        onSuccess: () => {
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

  // the picker opens for one suggestion (rejected once the upload lands) or none
  const pickFile = (suggestionId: string | null) => {
    setReplacing(suggestionId);
    fileRef.current?.click();
  };

  const uploadFile = (file: File | undefined) => {
    if (fileRef.current) fileRef.current.value = '';
    if (!file) return;
    setError(null);
    upload.mutate(
      { productId: item.goldProductId, file },
      {
        onSuccess: (product) => {
          // an upload is appended, so it is the last image (accepted
          // suggestions are counted separately, not listed here)
          const added = product.images?.at(-1)?.url;
          if (added) setCurrentImages((urls) => [...urls, added]);
          if (replacing) settle(replacing, false);
          setReplacing(null);
        },
        onError: (e) => setError(e instanceof Error ? e.message : 'Could not upload'),
      },
    );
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
          <ActionButton size="sm" variant="neutral" disabled={busy} onClick={() => pickFile(null)}>
            {upload.isPending && !replacing ? 'Uploading…' : 'Upload image'}
          </ActionButton>
        </div>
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
        onChange={(e) => uploadFile(e.target.files?.[0])}
      />

      {currentImages.length > 0 ? (
        <div className="mt-3 flex gap-2">
          {currentImages.map((url) => (
            <button
              key={url}
              type="button"
              onClick={() => setPreview(url)}
              className="h-14 w-14 rounded-lg border border-line"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- external/uploaded URLs, not a static asset */}
              <img src={resolveThumbUrl(url)} alt="current" className="h-full w-full object-contain" />
            </button>
          ))}
        </div>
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
                  <ActionButton size="sm" variant="neutral" disabled={busy} onClick={() => pickFile(s.id)}>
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
