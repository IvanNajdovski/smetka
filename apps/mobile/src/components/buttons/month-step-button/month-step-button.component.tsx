import { Pressable } from 'react-native';

import { AppIcon } from '@/components/icons/app-icon/app-icon.component';

import type { IMonthStepButtonProps } from './month-step-button.types';

// One month back or on, beside the month's name
export const MonthStepButton = ({ label, icon, to, onPress }: IMonthStepButtonProps) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityState={{ disabled: !to }}
    disabled={!to}
    onPress={() => to && onPress(to)}
    className={`h-11 w-11 items-center justify-center rounded-control active:opacity-60 ${to ? '' : 'opacity-25'}`}
  >
    <AppIcon name={icon} size={20} token="foreground" />
  </Pressable>
);
