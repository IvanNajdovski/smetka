'use client';

import { ProductActions } from '@/components/buttons/product-actions/product-actions.component';
import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from '@headlessui/react';
import { ArrowRightIcon, XMarkIcon } from '@heroicons/react/20/solid';
import { useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';
import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';

import type { IImagePreviewModalProps } from './image-preview-modal.types';

// a product photo at full size, its name as the title linking to the
// product page; opened by ProductPhotoButton from any list row
export const ImagePreviewModal = ({ config, onClose }: IImagePreviewModalProps) => {
  const t = useTranslations('ImagePreview');

  return (
    <Dialog open onClose={onClose} className="relative z-50">
      <DialogBackdrop
        transition
        className="fixed inset-0 bg-ink/60 transition-opacity duration-200 data-closed:opacity-0"
      />
      <div className="fixed inset-0 flex items-end justify-center p-0 sm:items-center sm:p-4">
        <DialogPanel
          transition
          className="relative flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-card border border-line bg-surface shadow-xl transition duration-200 data-closed:translate-y-4 data-closed:opacity-0 sm:rounded-card"
        >
          <div className="flex items-start gap-3 border-b border-line p-4">
            <DialogTitle className="min-w-0 flex-1 text-base font-semibold tracking-tight">
              {config.productId ? (
                <Link
                  href={`/products/${config.productId}`}
                  onClick={onClose}
                  className="rounded-control text-foreground hover:text-teal hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
                >
                  {config.title}
                </Link>
              ) : (
                config.title
              )}
            </DialogTitle>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('close')}
              className="flex size-8 shrink-0 items-center justify-center rounded-control text-slate hover:bg-background hover:text-foreground focus-visible:outline-2 focus-visible:outline-teal"
            >
              <XMarkIcon aria-hidden className="size-5" />
            </button>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center bg-photo p-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={resolveAssetUrl(config.imageUrl)}
              alt={config.title}
              className="max-h-[70dvh] w-auto max-w-full object-contain mix-blend-multiply"
            />
          </div>
          {config.productId && <ProductActions goldProductId={config.productId} name={config.title} details={{imageUrl:config.imageUrl}} />}
          {config.productId ? (
            <div className="border-t border-line p-3 text-right">
              <Link
                href={`/products/${config.productId}`}
                onClick={onClose}
                className="inline-flex items-center gap-1 rounded-control px-2.5 py-1.5 text-sm font-medium text-teal hover:bg-teal-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
              >
                {t('openProduct')}
                <ArrowRightIcon aria-hidden className="size-4" />
              </Link>
            </div>
          ) : null}
        </DialogPanel>
      </div>
    </Dialog>
  );
};
