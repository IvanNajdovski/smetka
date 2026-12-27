export type TActionButtonVariant = 'primary' | 'secondary' | 'danger';

export interface IActionButtonProps {
  label: string;
  onPress: () => void;
  variant?: TActionButtonVariant;
  loading?: boolean;
  loadingLabel?: string;
  disabled?: boolean;
}
