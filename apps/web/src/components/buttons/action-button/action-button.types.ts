import type { ReactNode } from 'react';

export type TActionButtonVariant = 'approve' | 'reject' | 'neutral';

export interface IActionButtonProps {
  variant: TActionButtonVariant;
  onClick: () => void;
  loading?: boolean;
  disabled?: boolean;
  children: ReactNode;
}
