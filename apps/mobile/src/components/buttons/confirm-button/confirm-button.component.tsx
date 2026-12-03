import { useEffect, useState } from 'react';
import { Pressable, Text } from 'react-native';

import type { IConfirmButtonProps } from './confirm-button.types';

const CONFIRM_MS = 3000;

// A two-tap text button for something that can't be undone (apps/web's
// confirm-button; no system dialogs): the second tap within 3 s confirms
export const ConfirmButton = ({ label, confirmLabel, onConfirm }: IConfirmButtonProps) => {
  const [isConfirming, setIsConfirming] = useState(false);

  const handlePress = () => {
    if (!isConfirming) return setIsConfirming(true);
    setIsConfirming(false);
    onConfirm();
  };

  useEffect(() => {
    if (!isConfirming) return;
    const timer = setTimeout(() => setIsConfirming(false), CONFIRM_MS);
    return () => clearTimeout(timer);
  }, [isConfirming]);

  return (
    <Pressable accessibilityRole="button" onPress={handlePress} hitSlop={8}>
      <Text className={`text-sm font-medium ${isConfirming ? 'text-danger' : 'text-slate'}`}>
        {isConfirming ? confirmLabel : label}
      </Text>
    </Pressable>
  );
};
