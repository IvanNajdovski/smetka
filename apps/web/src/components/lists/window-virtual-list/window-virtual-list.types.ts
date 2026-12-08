import type { ReactNode } from 'react';

export interface IWindowVirtualListProps<T> {
  items: T[];
  getKey: (item: T) => string;
  renderItem: (item: T, index: number) => ReactNode;
  /** an item's height before it's measured, gap included */
  estimateSize: number;
  /** each item's wrapper (the gap below it, e.g. `pb-12`) */
  itemClassName?: string;
  className?: string;
}
