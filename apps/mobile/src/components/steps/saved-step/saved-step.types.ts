export interface ISavedStepProps {
  receiptId: string;
  /** products this Save put on My products */
  addedCount: number;
  onView: () => void;
  onOpenMine: () => void;
  onScanAnother: () => void;
}
