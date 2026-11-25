import type { ReactNode } from 'react';

export type TActionButtonVariant = 'primary' | 'approve' | 'reject' | 'neutral';

export interface IActionButtonProps {
  variant: TActionButtonVariant;
  onClick: () => void;
  loading?: boolean;
  disabled?: boolean;
  /** `sm` for a button inside a card row; default `md` */
  size?: 'sm' | 'md';
  children: ReactNode;
}
