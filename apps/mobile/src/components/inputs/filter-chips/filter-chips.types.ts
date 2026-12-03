export interface IFilterChipOption {
  /** undefined: the "All" chip */
  value?: string;
  label: string;
}

export interface IFilterChipsProps {
  /** read out by screen readers for the whole row */
  label: string;
  options: IFilterChipOption[];
  value?: string;
  onChange: (value?: string) => void;
  /** smaller chips for a second, narrower row (Search's subcategories) */
  isSmall?: boolean;
}
