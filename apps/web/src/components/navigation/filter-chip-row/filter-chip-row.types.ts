export interface IFilterChipRowOption {
  id: string;
  label: string;
  count?: number;
}

export interface IFilterChipRowProps {
  options: IFilterChipRowOption[];
  /** the picked option's id; undefined is the "All" chip */
  value?: string;
  onChange: (id: string | undefined) => void;
  /** adds a first chip that clears the pick (value undefined) */
  allLabel?: string;
  /** the group's accessible name */
  label: string;
  className?: string;
}
