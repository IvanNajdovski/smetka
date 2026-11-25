import type { ReactNode } from 'react';

export interface IAdminShellProps {
  /** shown in the top bar on small screens, where the sidebar is hidden */
  title: string;
  children: ReactNode;
  /** max-w-7xl instead of max-w-3xl, for pages with side-by-side panels
   *  (catalog, brands, manufacturers, chains). */
  wide?: boolean;
}

export interface IAdminNavItem {
  href: string;
  label: string;
}

export interface IAdminNavGroup {
  label: string;
  items: IAdminNavItem[];
}
