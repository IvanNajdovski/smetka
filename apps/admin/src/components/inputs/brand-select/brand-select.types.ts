export interface IBrandSelectValue {
  id: string;
  name: string;
}

export interface IBrandSelectProps {
  label: string;
  /** the brand now, or null for "no brand" */
  value: IBrandSelectValue | null;
  onChange: (value: IBrandSelectValue | null) => void;
  disabled?: boolean;
}
