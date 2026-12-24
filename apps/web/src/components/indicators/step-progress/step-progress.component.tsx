import type { IStepProgressProps } from './step-progress.types';

// where a flow stands, not a way to move in it (that is navigation/stepper)
export const StepProgress = ({ steps, current }: IStepProgressProps) => (
  <ol className="flex gap-2">
    {steps.map((step, index) => (
      <li
        key={step}
        aria-current={index === current ? 'step' : undefined}
        className={`flex-1 border-t-2 pt-1.5 text-xs ${index <= current ? 'border-teal' : 'border-line'} ${
          index === current ? 'font-semibold text-foreground' : 'text-slate'
        }`}
      >
        {step}
      </li>
    ))}
  </ol>
);
