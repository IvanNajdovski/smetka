export interface IWeightPickerProps {
  /** kilograms */
  qty: number;
  /** the product, for the button's label */
  name: string;
  onChange: (qty: number) => void;
}
