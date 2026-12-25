import type { ReactNode } from 'react';

export interface IAccordionButtonProps {
  label: string;
  icon?: ReactNode;
  /** at the right end, before the arrow */
  detail?: string;
  isOpen: boolean;
  onToggle: () => void;
}
