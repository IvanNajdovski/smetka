import type { ReactNode } from 'react';

export interface IScrollRowProps {
  /** the row's items, laid out in one line */
  children: ReactNode;
  /** the row's accessible name */
  label: string;
}
