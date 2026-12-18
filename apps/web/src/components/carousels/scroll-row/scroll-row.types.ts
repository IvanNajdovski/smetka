import type { ReactNode } from 'react';

export interface IScrollRowProps {
  /** the row's items, laid out in one line */
  children: ReactNode;
  /** the row's accessible name */
  label: string;
  /** the colour the edges fade into (a Tailwind `from-*` class) */
  fadeClass?: string;
  currentPath?: string;
  className?: string;
}
