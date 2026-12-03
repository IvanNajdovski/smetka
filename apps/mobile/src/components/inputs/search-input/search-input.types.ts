export interface ISearchInputProps {
  /** the visible label above the box (inputs have labels, not placeholders) */
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoFocus?: boolean;
}
