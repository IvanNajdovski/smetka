import { Pressable, Text } from 'react-native';

import type { IAddButtonProps } from './add-button.types';

// + puts a product on the list (or trip), ✓ takes it off again
export const AddButton = ({ isOn, label, onToggle }: IAddButtonProps) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityState={{ selected: isOn }}
    hitSlop={3}
    onPress={onToggle}
    className={`h-10 w-10 items-center justify-center rounded-control border ${
      isOn ? 'border-teal bg-teal-soft' : 'border-line bg-surface active:bg-teal-soft'
    }`}
  >
    <Text className={`text-lg ${isOn ? 'text-teal' : 'text-foreground'}`}>{isOn ? '✓' : '+'}</Text>
  </Pressable>
);
