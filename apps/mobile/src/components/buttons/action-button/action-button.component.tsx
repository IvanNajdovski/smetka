import { ActivityIndicator, Pressable, Text } from 'react-native';

import { AppIcon } from '@/components/icons/app-icon/app-icon.component';

import { ACTION_BUTTON_CONTAINER_CLASSES, ACTION_BUTTON_LABEL_CLASSES } from './action-button.constants';
import type { IActionButtonProps } from './action-button.types';

export const ActionButton = ({
  label,
  onPress,
  variant = 'primary',
  icon,
  loading = false,
  loadingLabel,
  disabled = false,
}: IActionButtonProps) => {
  const isDisabled = disabled || loading;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      onPress={onPress}
      disabled={isDisabled}
      className={`flex-row items-center justify-center gap-2 rounded-chip px-6 py-3.5 ${ACTION_BUTTON_CONTAINER_CLASSES[variant]} ${isDisabled ? 'opacity-50' : ''}`}
    >
      {loading ? <ActivityIndicator size="small" className={ACTION_BUTTON_LABEL_CLASSES[variant]} /> : null}
      {icon && !loading ? <AppIcon name={icon} token={variant === 'primary' ? 'paper' : 'foreground'} size={20} /> : null}
      <Text className={`text-base font-medium ${ACTION_BUTTON_LABEL_CLASSES[variant]}`}>
        {loading && loadingLabel ? loadingLabel : label}
      </Text>
    </Pressable>
  );
};
