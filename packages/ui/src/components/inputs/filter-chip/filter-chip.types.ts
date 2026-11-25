export interface IFilterChipProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** how many rows the filter would leave, shown after the label */
  count?: number;
}
