'use client';

import { Dialog, DialogBackdrop, DialogPanel } from '@headlessui/react';

import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';

import type { IImagePreviewModalProps } from './image-preview-modal.types';

// The full-size image in a 600x600 box (smaller on narrow screens), for
// reviewing a product photo; closes on Escape, a backdrop click or ✕.
export const ImagePreviewModal = ({ url, alt = '', onClose }: IImagePreviewModalProps) => (
  <Dialog open={url !== null} onClose={onClose} className="relative z-50">
    <DialogBackdrop className="fixed inset-0 bg-ink/60" />
    <div className="fixed inset-0 flex items-center justify-center p-4">
      <DialogPanel className="relative rounded-xl border border-line bg-surface p-3 shadow-xl">
        <button
          type="button"
          onClick={onClose}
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
              className="h-[min(600px,calc(100vh-6rem))] w-[min(600px,calc(100vw-3rem))] object-contain"
            />
          </a>
        ) : null}
      </DialogPanel>
    </div>
  </Dialog>
);
