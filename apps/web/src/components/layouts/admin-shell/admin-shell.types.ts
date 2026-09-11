import type { ReactNode } from 'react';

export interface IAdminShellProps {
  title: string;
  children: ReactNode;
  /** the catalog browser needs more horizontal room than the single-column
   *  merge-review card list (category picker + product grid side by side) —
   *  default stays the original narrower width so merge-review is unaffected. */
  wide?: boolean;
}
