import type { ReactNode } from 'react';

export interface IConfirmButtonProps {
  /** what the button says at first */
  children: ReactNode;
  /** what it says once armed ("Tap again to clear 3") */
  confirmLabel: ReactNode;
  onConfirm: () => void;
  className?: string;
  disabled?: boolean;
}
