import { Pressable, Text, View } from 'react-native';

import type { IStepperProps } from './stepper.types';

// A multi-step flow's steps in one row (apps/web's navigation/stepper):
// numbered, done ones ticked, the open one filled, later ones disabled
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
          className={`flex-1 items-center gap-1 border-b-2 pb-2 ${isOpen ? 'border-teal' : 'border-line'} ${step.isDisabled ? 'opacity-40' : ''}`}
        >
          <View
            className={`h-6 w-6 items-center justify-center rounded-full ${isOpen ? 'bg-foreground' : step.isDone ? 'bg-teal-soft' : 'border border-line'}`}
          >
            <Text className={`text-xs font-semibold ${isOpen ? 'text-background' : step.isDone ? 'text-teal' : 'text-slate'}`}>
              {step.isDone ? '✓' : index + 1}
            </Text>
          </View>
          <Text numberOfLines={1} className={`text-xs ${isOpen ? 'font-semibold text-foreground' : 'text-slate'}`}>
            {step.label}
          </Text>
        </Pressable>
      );
    })}
  </View>
);
