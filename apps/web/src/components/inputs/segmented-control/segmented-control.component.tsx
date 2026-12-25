import { Radio, RadioGroup } from '@headlessui/react';

import type { ISegmentedControlProps } from './segmented-control.types';

// One choice out of a few, side by side (apps/mobile's segmented-control)
export const SegmentedControl = <TValue extends string>({ label, options, value, onChange }: ISegmentedControlProps<TValue>) => (
  <RadioGroup aria-label={label} value={value} onChange={onChange} className="flex rounded-control border border-line">
    {options.map((option) => (
      <Radio
        key={option.value}
        value={option.value}
        className="flex-1 cursor-pointer rounded-control px-2 py-2 text-center text-sm font-medium text-foreground hover:bg-ink-2/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal data-checked:bg-foreground data-checked:text-background"
      >
        {option.label}
      </Radio>
    ))}
  </RadioGroup>
);
