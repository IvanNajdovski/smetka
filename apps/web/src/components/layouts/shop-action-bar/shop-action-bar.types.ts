import type { ReactNode } from 'react';

export interface IShopActionBarProps {
  /** where the step stands, in one line ("18 products · 1.840 ден") */
  summary: ReactNode;
  /** a second, smaller line (budget, a reason the action waits) */
  detail?: ReactNode;
  actionLabel: string;
  onAction: () => void;
  isDisabled?: boolean;
  /** an icon after the label */
  icon?: ReactNode;
}
