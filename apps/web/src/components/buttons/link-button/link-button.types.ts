import type { ReactNode } from 'react';

export type TLinkButtonVariant = 'primary' | 'secondary' | 'ghost';

export interface ILinkButtonProps {
  href: string;
  variant?: TLinkButtonVariant;
  children: ReactNode;
  className?: string;
}
