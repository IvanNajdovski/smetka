import type { ReactNode } from 'react';

export interface IAccountShellProps {
  title: string;
  description?: string;
  /** buttons beside the title */
  actions?: ReactNode;
  /** a link back above the title (a receipt's page goes back to Receipts) */
  back?: { href: string; label: string };
  children: ReactNode;
}
