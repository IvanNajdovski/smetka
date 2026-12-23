export interface IShopMenuProps {
  /** saving or ending is under way */
  isBusy?: boolean;
  /** absent when there is nothing to save, or signed out */
  onSaveAsList?: () => void;
  /** asks first; absent when there is nothing to cancel */
  onCancel?: () => void;
}
