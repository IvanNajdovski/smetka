import type { ProductViewModeEnum } from './view-mode-toggle.constants';

export interface IViewModeToggleProps {
  value: ProductViewModeEnum;
  onChange: (mode: ProductViewModeEnum) => void;
  className?: string;
}
