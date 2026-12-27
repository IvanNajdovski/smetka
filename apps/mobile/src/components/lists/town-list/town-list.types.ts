export interface ITownListProps {
  /** the town saved now */
  town?: string;
  onPick: (town: string) => void;
  disabled?: boolean;
}
