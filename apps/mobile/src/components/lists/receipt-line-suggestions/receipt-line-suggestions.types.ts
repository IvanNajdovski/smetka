export interface IReceiptLineSuggestionsProps {
  receiptId: string;
  lineId: string;
  /** called once the pick is saved */
  onMatched: () => void;
  /** the product a matched line has now, when it's being changed */
  currentProductId?: string;
}
