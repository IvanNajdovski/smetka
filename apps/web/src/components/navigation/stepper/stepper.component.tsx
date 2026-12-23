import { CheckIcon } from '@heroicons/react/20/solid';

import type { IStepperProps } from './stepper.types';

// A multi-step flow's steps in one row, equal widths (as in the app): a
// numbered circle (a tick once done) over the step's name, underlined when
// open. A step that can't be opened yet is disabled; the open one is
// `aria-current="step"`.
export const Stepper = ({ steps, current, onSelect, label }: IStepperProps) => (
  <nav aria-label={label}>
    <ol className="flex gap-2">
      {steps.map((step, index) => {
        const isCurrent = index === current;
        return (
          <li key={step.label} className="min-w-0 flex-1">
            <button
              type="button"
              onClick={() => onSelect(index)}
              disabled={step.isDisabled}
              aria-current={isCurrent ? 'step' : undefined}
              className={`flex w-full flex-col items-center gap-1 border-b-2 pb-2 transition-colors focus-visible:outline-2 focus-visible:outline-teal disabled:cursor-not-allowed disabled:opacity-40 ${
                isCurrent ? 'border-teal' : 'border-line enabled:hover:border-teal'
              }`}
            >
              <span
                className={`flex size-6 items-center justify-center rounded-full text-xs font-semibold tabular-nums ${
                  isCurrent ? 'bg-teal text-paper' : step.isDone ? 'bg-teal-soft text-teal' : 'border border-line text-slate'
                }`}
              >
                {step.isDone ? <CheckIcon aria-hidden className="size-4" /> : index + 1}
              </span>
              <span className={`max-w-full truncate text-xs sm:text-sm ${isCurrent ? 'font-semibold text-foreground' : 'text-slate'}`}>
                {step.label}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  </nav>
);
