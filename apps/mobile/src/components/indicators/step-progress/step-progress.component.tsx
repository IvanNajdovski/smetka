import { Text, View } from 'react-native';

import type { IStepProgressProps } from './step-progress.types';

// Where a flow stands, not a way to move in it (that is navigation/stepper)
export const StepProgress = ({ steps, current }: IStepProgressProps) => (
  <View
    accessible
    accessibilityRole="progressbar"
    accessibilityValue={{ min: 1, max: steps.length, now: current + 1, text: steps[current] }}
    className="flex-row gap-2 px-5 pb-3"
  >
    {steps.map((step, index) => (
      <View key={step} className={`flex-1 border-t-2 pt-1.5 ${index <= current ? 'border-teal' : 'border-line'}`}>
        <Text className={`text-xs ${index === current ? 'font-semibold text-foreground' : 'text-slate'}`}>{step}</Text>
      </View>
    ))}
  </View>
);
