export interface IAddButtonProps {
  /** on the list (or trip) already: shows ✓ */
  isOn: boolean;
  /** what a press does, with the product's name */
  label: string;
  onToggle: () => void;
}
