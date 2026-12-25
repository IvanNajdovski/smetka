import { useTranslations } from 'next-intl';
import { XMarkIcon } from '@heroicons/react/20/solid';

import type { IReceiptPhotoListProps } from './receipt-photo-list.types';

// The photos of one receipt, numbered in the order they are read (top to bottom)
export const ReceiptPhotoList = ({ photos, onRemove }: IReceiptPhotoListProps) => {
  const t = useTranslations('Receipts');

  return (
    <ol className="flex flex-wrap justify-center gap-3">
      {photos.map((photo, index) => (
        <li key={photo.id} className="relative">
          {/* eslint-disable-next-line @next/next/no-img-element -- a local object URL, nothing to optimize */}
          <img
            src={photo.url}
            alt={t('photoNumber', { number: index + 1 })}
            className="h-32 w-24 rounded-control border border-line object-cover"
          />
          <span aria-hidden className="absolute bottom-1 left-1 rounded-control bg-surface px-1.5 text-xs font-medium">
            {index + 1}
          </span>
          <button
            type="button"
            onClick={() => onRemove(photo.id)}
            aria-label={t('removePhoto', { number: index + 1 })}
            className="absolute -top-2 -right-2 rounded-full border border-line bg-surface p-1 text-slate hover:text-foreground focus-visible:outline-2 focus-visible:outline-teal"
          >
            <XMarkIcon aria-hidden className="size-4" />
          </button>
        </li>
      ))}
    </ol>
  );
};
