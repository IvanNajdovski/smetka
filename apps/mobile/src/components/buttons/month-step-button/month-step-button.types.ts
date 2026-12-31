import type { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';

export interface IMonthStepButtonProps {
  label: string;
  icon: AppIconEnum;
  /** the month it leads to ("2026-11"); without one it's off */
  to?: string;
  onPress: (month: string) => void;
}
