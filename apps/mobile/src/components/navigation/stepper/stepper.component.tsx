import { Pressable, Text, View } from 'react-native';

import type { IStepperProps } from './stepper.types';

// A multi-step flow's steps in one row (apps/web's navigation/stepper):
// done ones ticked, the open one underlined, later ones disabled
// until they can be reached.
export const Stepper = ({ steps, current, onSelect }: IStepperProps) => (
  <View className="flex-row gap-2">
    {steps.map((step, index) => {
      const isOpen = index === current;
      return (
        <Pressable
          key={step.label}
          accessibilityRole="tab"
          accessibilityState={{ selected: isOpen, disabled: step.isDisabled }}
          disabled={step.isDisabled || isOpen}
          onPress={() => onSelect(index)}
          className={`min-h-10 flex-1 flex-row items-center justify-center gap-1 border-b-2 py-2 ${isOpen ? 'border-teal' : 'border-line'} ${step.isDisabled ? 'opacity-40' : ''}`}
        >
          {step.isDone ? <Text className="text-xs font-semibold text-teal">✓</Text> : null}
          <Text numberOfLines={1} className={`shrink text-xs ${isOpen ? 'font-semibold text-foreground' : 'text-slate'}`}>
            {step.label}
          </Text>
        </Pressable>
      );
    })}
  </View>
);
