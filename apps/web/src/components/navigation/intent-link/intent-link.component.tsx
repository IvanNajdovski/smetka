'use client';

import { useRef } from 'react';
import type { FocusEvent, PointerEvent, TouchEvent } from 'react';

import { BaseLink, useRouter } from '@/i18n/navigation-base';

import type { TIntentLinkProps } from './intent-link.types';

// The site's Link (exported as `Link` from `@/i18n/navigation`). Next.js
// prefetches every link that scrolls into view; on these pages (product
// grids, brand rows, carousels) that was ~525 background requests in a
// 71-second visit against 29 pages actually opened, each one a request
// through the tunnel to the NAS (mostly answered from the hourly page cache).
// This prefetches only when the pointer enters the link, a finger touches it
// or it gets keyboard focus: ~100-300 ms before the click. The pages are
// cached (revalidate = 3600), so that prefetch fetches the whole page and it
// still opens about as fast. An explicit `prefetch` prop keeps Next.js's own
// behaviour for that link.
export const IntentLink = ({ prefetch, onPointerEnter, onTouchStart, onFocus, ...props }: TIntentLinkProps) => {
  const router = useRouter();

  const prefetched = useRef(false);

  const { href, locale } = props;
  // the site's own pages only (every Link passes a string href today)
  const target = typeof href === 'string' && href.startsWith('/') ? href : undefined;

  const prefetchOnIntent = () => {
    if (prefetch !== undefined || !target || prefetched.current) return;
    prefetched.current = true;
    router.prefetch(target, locale ? { locale } : undefined);
  };

  const handlePointerEnter = (event: PointerEvent<HTMLAnchorElement>) => {
    onPointerEnter?.(event);
    prefetchOnIntent();
  };

  const handleTouchStart = (event: TouchEvent<HTMLAnchorElement>) => {
    onTouchStart?.(event);
    prefetchOnIntent();
  };

  const handleFocus = (event: FocusEvent<HTMLAnchorElement>) => {
    onFocus?.(event);
    prefetchOnIntent();
  };

  return (
    <BaseLink
      {...props}
      prefetch={prefetch ?? false}
      onPointerEnter={handlePointerEnter}
      onTouchStart={handleTouchStart}
      onFocus={handleFocus}
    />
  );
};
