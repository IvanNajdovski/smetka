import type { ReactNode } from 'react';

export interface IAccountShellProps {
  title: string;
  /** before the title (a receipt's page: the chain's logo) */
  icon?: ReactNode;
  description?: string;
  /** buttons beside the title */
  actions?: ReactNode;
  /** a link back above the title (a receipt's page goes back to Receipts) */
  back?: { href: string; label: string };
  children: ReactNode;
}

export interface IAccountTab {
  href: '/lists' | '/my-products' | '/receipts' | '/notifications' | '/account';
  /** the label's key in the Account namespace */
  labelKey: 'lists' | 'myProducts' | 'receipts' | 'notifications' | 'settings';
}
