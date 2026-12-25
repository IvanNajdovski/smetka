export interface ISegmentedControlOption<TValue extends string> {
  value: TValue;
  label: string;
}

export interface ISegmentedControlProps<TValue extends string> {
  /** read out by screen readers for the whole group */
  label: string;
  options: ISegmentedControlOption<TValue>[];
  value: TValue;
  onChange: (value: TValue) => void;
}
