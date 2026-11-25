'use client';

import { Dialog, DialogBackdrop, DialogPanel } from '@headlessui/react';
import { useState } from 'react';

import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';

import type { IImagePreviewModalProps } from './image-preview-modal.types';

// The full-size image in a 600x600 box (smaller on narrow screens), for
// reviewing a product photo; closes on Escape, a backdrop click or ✕. With
// `onRemove` it also offers Remove, which asks once more before calling it.
export const ImagePreviewModal = ({ url, alt = '', onClose, onRemove, removing, removeError }: IImagePreviewModalProps) => {
  const [confirming, setConfirming] = useState(false);

  const close = () => {
    setConfirming(false);
    onClose();
  };

  return (
    <Dialog open={url !== null} onClose={close} className="relative z-50">
      <DialogBackdrop className="fixed inset-0 bg-ink/60" />
      <div className="fixed inset-0 flex items-center justify-center p-4">
        <DialogPanel className="relative rounded-xl border border-line bg-surface p-3 shadow-xl">
          <button
            type="button"
            onClick={close}
            className="absolute right-2 top-1 text-lg text-slate hover:text-foreground"
            aria-label="Close"
          >
            ✕
          </button>
          {url ? (
            <a href={resolveAssetUrl(url)} target="_blank" rel="noreferrer" title="Open the original in a new tab">
              {/* eslint-disable-next-line @next/next/no-img-element -- external and API-served images, no next/image loader */}
              <img
                src={resolveAssetUrl(url)}
                alt={alt}
                className="h-[min(600px,calc(100vh-8rem))] w-[min(600px,calc(100vw-3rem))] object-contain"
              />
            </a>
          ) : null}
          {onRemove ? (
            <div className="mt-2 flex flex-wrap items-center justify-end gap-2 text-sm">
              {removeError ? <span className="mr-auto text-danger">{removeError}</span> : null}
              {confirming ? (
                <>
                  <span className="text-foreground">Remove this image from the product?</span>
                  <button
                    type="button"
                    onClick={onRemove}
                    disabled={removing}
                    className="rounded-control border border-danger px-3 py-1 text-danger hover:bg-danger-soft disabled:opacity-50"
                  >
                    {removing ? 'Removing…' : 'Yes, remove'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirming(false)}
                    disabled={removing}
                    className="rounded-control border border-line px-3 py-1 text-foreground hover:border-ink-2/40"
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirming(true)}
                  className="rounded-control border border-line px-3 py-1 text-danger hover:border-danger"
                >
                  Remove
                </button>
              )}
            </div>
          ) : null}
        </DialogPanel>
      </div>
    </Dialog>
  );
};
