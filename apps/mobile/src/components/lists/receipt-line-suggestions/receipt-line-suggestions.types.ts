export interface IReceiptLineSuggestionsProps {
  receiptId: string;
  lineId: string;
  /** called once the pick is saved */
  onMatched: () => void;
}
