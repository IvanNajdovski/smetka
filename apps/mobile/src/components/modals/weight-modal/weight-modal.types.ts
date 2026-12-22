export interface IWeightModalProps {
  /** kilograms */
  qty: number;
  /** the product */
  name: string;
  onChange: (qty: number) => void;
  onClose: () => void;
}
