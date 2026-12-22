export interface IMultiSelectOption {
  id: string;
  label: string;
}

export interface IMultiSelectProps {
  label: string;
  options: IMultiSelectOption[];
  /** the picked ids; none picked means all */
  value: string[];
  onChange: (value: string[]) => void;
  /** shown, and offered first, while none is picked */
  allLabel: string;
}
