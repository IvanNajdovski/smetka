import type { ReactNode } from 'react';

export interface IAdminShellProps {
  title: string;
  children: ReactNode;
  /** max-w-6xl instead of max-w-3xl, for pages with side-by-side panels
   *  (catalog, brands, manufacturers, chains). */
  wide?: boolean;
}
