export interface IStepperStep {
  label: string;
  isDone?: boolean;
  isDisabled?: boolean;
}

export interface IStepperProps {
  steps: IStepperStep[];
  /** the open step's index */
  current: number;
  onSelect: (index: number) => void;
}
