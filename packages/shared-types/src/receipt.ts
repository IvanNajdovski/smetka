export enum ReceiptParseStatusEnum {
  Ok = 'ok',
  TotalMismatch = 'total_mismatch',
  Manual = 'manual',
}

/** VAT classes on a Macedonian fiscal receipt: A=18%, Б=5%, В=10%, Г=0% — see services/ingest CLAUDE.md / docs/receipt-format.md for the raw layout this is parsed from. */
export enum VatClassEnum {
  Standard = 'A',
  Reduced5 = 'Б',
  Reduced10 = 'В',
  Zero = 'Г',
}

/** UNIQUE(deviceSerial, receiptNumber) is the deduplication key — both come from the receipt's QR payload. */
export interface IReceipt {
  id: string;
  userId: string;
  /** resolved via fiscalDevice.serial -> store; null until that lookup succeeds */
  storeId?: string;
  deviceSerial: string;
  receiptNumber: string;
  purchasedAt: string;
  total: number;
  vatTotal: number;
  /** total_mismatch means sum(receiptLine.lineTotal) != total — never silently store a bad parse, ask the user to retake */
  parseStatus: ReceiptParseStatusEnum;
}

export interface IReceiptLine {
  id: string;
  receiptId: string;
  /** letter + 7 digits, e.g. "J6301170" — makes within-chain matching a dictionary lookup, no fuzzy matching needed */
  chainSku?: string;
  rawString: string;
  qty: number;
  unitPrice: number;
  lineTotal: number;
  vatClass: VatClassEnum;
  /** resolved via chainSku against product_alias; personal history/inflation need no string matching at all once this is set */
  productId?: string;
}
