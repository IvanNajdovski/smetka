export interface IConfirmButtonProps {
  label: string;
  /** shown after the first tap; a second tap within 3 s confirms */
  confirmLabel: string;
  onConfirm: () => void;
}
