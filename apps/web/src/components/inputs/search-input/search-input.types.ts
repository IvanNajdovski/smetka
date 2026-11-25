export interface ISearchInputProps {
  value: string;
  onChange: (value: string) => void;
  /** the accessible name */
  label: string;
  placeholder?: string;
  className?: string;
}
