'use client';

import { CheckIcon } from '@heroicons/react/20/solid';

import type { IStepperProps } from './stepper.types';

// A multi-step flow's steps in one row: a numbered circle (a tick once done)
// and the step's name, joined by a line. A step that can't be opened yet is
// disabled; the open one is `aria-current="step"`. On phones the names of the
// steps not open shrink away, so the row fits at 360 px.
export const Stepper = ({ steps, current, onSelect, label }: IStepperProps) => (
  <nav aria-label={label}>
    <ol className="flex items-center gap-2">
      {steps.map((step, index) => {
        const isCurrent = index === current;
        return (
          <li key={step.label} className={`flex min-w-0 items-center gap-2 ${index < steps.length - 1 ? 'flex-1' : ''}`}>
            <button
              type="button"
              onClick={() => onSelect(index)}
              disabled={step.isDisabled}
              aria-current={isCurrent ? 'step' : undefined}
              className="group flex min-h-10 min-w-0 shrink-0 items-center gap-2 rounded-control py-1 pr-1.5 text-left disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-teal"
            >
              <span
                className={`flex size-7 shrink-0 items-center justify-center rounded-full border-2 text-xs font-semibold tabular-nums transition-colors ${
                  isCurrent
                    ? 'border-teal bg-teal text-paper'
                    : step.isDone
                      ? 'border-teal bg-teal-soft text-teal group-hover:bg-teal group-hover:text-paper'
                      : 'border-line text-slate group-enabled:group-hover:border-teal group-enabled:group-hover:text-teal'
                } group-disabled:opacity-50`}
              >
                {step.isDone && !isCurrent ? <CheckIcon aria-hidden className="size-4" /> : index + 1}
              </span>
              <span
                className={`truncate text-sm font-medium ${isCurrent ? 'text-foreground' : 'hidden text-slate sm:inline'} group-disabled:opacity-50`}
              >
                {step.label}
              </span>
            </button>
            {index < steps.length - 1 ? (
              <span aria-hidden className={`h-0.5 min-w-3 flex-1 rounded-full ${step.isDone ? 'bg-teal' : 'bg-line'}`} />
            ) : null}
          </li>
        );
      })}
    </ol>
  </nav>
);
