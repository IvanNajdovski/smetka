export interface IShopActionBarProps {
  /** where the step stands, in one line ("18 products · 1.840 ден") */
  summary: string;
  /** a second, smaller line (budget, a reason the action waits) */
  detail?: string;
  actionLabel: string;
  onAction: () => void;
  isDisabled?: boolean;
  isLoading?: boolean;
}
