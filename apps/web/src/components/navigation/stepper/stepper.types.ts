export interface IStepperStep {
  label: string;
  isDone?: boolean;
  /** can't be opened yet (an earlier step isn't finished) */
  isDisabled?: boolean;
}

export interface IStepperProps {
  steps: IStepperStep[];
  /** the open step, from 0 */
  current: number;
  onSelect: (index: number) => void;
  /** the row's name for screen readers */
  label: string;
}
