'use client';

import { useEffect, useRef, useState } from 'react';
import { useWindowVirtualizer } from '@tanstack/react-virtual';

import { WINDOW_VIRTUAL_OVERSCAN, WINDOW_VIRTUAL_SSR_RECT } from './window-virtual-list.constants';
import type { IWindowVirtualListProps } from './window-virtual-list.types';

// a page-length list virtualized against the window (TanStack Virtual): only
// the items near the screen are in the DOM, each measured as it renders (so
// items of any height work), and the server renders the first few. The
// "By category" rows of /products, My products, brand pages and /brands use it
export const WindowVirtualList = <T,>({ items, getKey, renderItem, estimateSize, itemClassName = '', className = '' }: IWindowVirtualListProps<T>) => {
  const listRef = useRef<HTMLDivElement>(null);
  // where the list starts on the page, which the window scroll is measured from
  const [scrollMargin, setScrollMargin] = useState(0);

  const virtualizer = useWindowVirtualizer({
    count: items.length,
    estimateSize: () => estimateSize,
    overscan: WINDOW_VIRTUAL_OVERSCAN,
    scrollMargin,
    initialRect: WINDOW_VIRTUAL_SSR_RECT,
  });

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const measure = () => setScrollMargin(el.getBoundingClientRect().top + window.scrollY);
    measure();
    // chips wrapping or a banner above move the list
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    return () => observer.disconnect();
  }, [items.length]);

  return (
    <div ref={listRef} className={`relative ${className}`} style={{ height: virtualizer.getTotalSize() }}>
      {virtualizer.getVirtualItems().map((v) => {
        const item = items[v.index];
        return (
          <div
            key={getKey(item)}
            data-index={v.index}
            ref={virtualizer.measureElement}
            className={`absolute inset-x-0 top-0 ${itemClassName}`}
            style={{ transform: `translateY(${v.start - virtualizer.options.scrollMargin}px)` }}
          >
            {renderItem(item, v.index)}
          </div>
        );
      })}
    </div>
  );
};
