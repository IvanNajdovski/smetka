import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronLeftIcon, ChevronRightIcon } from '@heroicons/react/20/solid';

import { PHOTO_COLUMNS } from './receipt-photo-list.constants';
import type { IReceiptPhotoListProps } from './receipt-photo-list.types';

const ARROW =
  'flex h-28 w-9 shrink-0 items-center justify-center rounded-control border border-line bg-surface text-foreground hover:bg-background disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-teal sm:h-32';

// The photos of one receipt in one row of three, numbered from the top of the
// receipt down (apps/mobile's receipt-photo-strip); past three, arrows at
// both ends move it by one photo. A photo opens at full size.
export const ReceiptPhotoList = ({ photos, onOpen }: IReceiptPhotoListProps) => {
  const t = useTranslations('Receipts');
  const lastStart = Math.max(0, photos.length - PHOTO_COLUMNS);
  const [start, setStart] = useState(lastStart);
  const [shownCount, setShownCount] = useState(photos.length);

  // a photo just added is always in view
  if (photos.length !== shownCount) {
    setShownCount(photos.length);
    setStart(photos.length > shownCount ? lastStart : Math.min(start, lastStart));
  }

  return (
    <div className="flex w-full items-center gap-2">
      {lastStart > 0 ? (
        <button type="button" aria-label={t('earlierPhotos')} disabled={start === 0} onClick={() => setStart(start - 1)} className={ARROW}>
          <ChevronLeftIcon aria-hidden className="size-5" />
        </button>
      ) : null}
      <ol start={start + 1} className="grid min-w-0 flex-1 grid-cols-3 gap-2">
        {photos.slice(start, start + PHOTO_COLUMNS).map((photo, column) => (
          <li key={photo.id}>
            <button
              type="button"
              onClick={() => onOpen(start + column)}
              aria-label={t('openPhoto', { number: start + column + 1 })}
              className="relative block h-28 w-full overflow-hidden rounded-control border border-line hover:border-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal sm:h-32"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- a local object URL, nothing to optimize */}
              <img src={photo.url} alt="" className="size-full object-cover" />
              <span aria-hidden className="absolute bottom-1 left-1 rounded-control bg-surface px-1.5 text-xs font-medium text-foreground">
                {start + column + 1}
              </span>
            </button>
          </li>
        ))}
      </ol>
      {lastStart > 0 ? (
        <button type="button" aria-label={t('laterPhotos')} disabled={start >= lastStart} onClick={() => setStart(start + 1)} className={ARROW}>
          <ChevronRightIcon aria-hidden className="size-5" />
        </button>
      ) : null}
    </div>
  );
};
