import type { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';

export type TActionButtonVariant = 'primary' | 'secondary' | 'danger';

export interface IActionButtonProps {
  label: string;
  onPress: () => void;
  variant?: TActionButtonVariant;
  /** before the label */
  icon?: AppIconEnum;
  loading?: boolean;
  loadingLabel?: string;
  disabled?: boolean;
}
