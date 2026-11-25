export interface IMergeBarOption {
  id: string;
  label: string;
}

export interface IMergeBarProps {
  /** the selected rows (two or more show the bar) */
  options: IMergeBarOption[];
  keeperId?: string;
  onKeeperChange: (id: string) => void;
  /** what is kept, e.g. "brand" or "product" (the select's label) */
  noun: string;
  onMerge: () => void;
  onClear: () => void;
  isPending: boolean;
  error?: string;
}
