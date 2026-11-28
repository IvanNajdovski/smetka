import type { IBaseSelectOption } from '../base-select/base-select.types';

export interface IBaseMultiSelectProps {
  options: IBaseSelectOption[];
  /** the picked values; empty means all */
  value: string[];
  onChange: (value: string[]) => void;
  /** the button's text when nothing (or everything) is picked */
  allLabel: string;
  'aria-label': string;
  className?: string;
}
