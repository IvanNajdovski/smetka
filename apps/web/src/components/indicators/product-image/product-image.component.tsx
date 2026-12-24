'use client';

import { useCallback, useState } from 'react';
import { PhotoIcon } from '@heroicons/react/24/outline';

import { resolveAssetUrl, resolveThumbUrl } from '@/utils/helpers/asset-url.helpers';

import type { IProductImageProps } from './product-image.types';

// a product's photo, filling its `bg-photo` plate; without one, or when it
// fails to load, a gray plate with a photo icon
export const ProductImage = ({ imageUrl, alt = '', full = false, loading, className = '' }: IProductImageProps) => {
  // the address, not a flag: a reused row gets a new photo
  const [failedUrl, setFailedUrl] = useState<string>();

  // a photo in the server's HTML can fail before React listens for errors
  const checkLoaded = useCallback(
    (img: HTMLImageElement | null) => {
      if (img?.complete && img.naturalWidth === 0) setFailedUrl(imageUrl);
    },
    [imageUrl],
  );

  if (!imageUrl || imageUrl === failedUrl) {
    return (
      <span aria-hidden={!alt} className="flex size-full items-center justify-center bg-photo-empty text-slate">
        <PhotoIcon aria-hidden className="size-[45%] max-h-20 max-w-20" />
        {alt ? <span className="sr-only">{alt}</span> : null}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- external and API-served images, no next/image loader
    <img
      ref={checkLoaded}
      src={full ? resolveAssetUrl(imageUrl) : resolveThumbUrl(imageUrl)}
      alt={alt}
      loading={loading}
      draggable={false}
      onError={() => setFailedUrl(imageUrl)}
      className={`size-full object-contain mix-blend-multiply ${className}`}
    />
  );
};
