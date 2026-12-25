export interface IAccordionButtonProps {
  label: string;
  /** at the right end, before the arrow */
  detail?: string;
  isOpen: boolean;
  onToggle: () => void;
}
