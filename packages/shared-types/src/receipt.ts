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
  /** false while a website scan is a draft (POST /receipts/:id/save stores it) */
  saved: boolean;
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
  /** resolved via chainSku/rawString against silver_products, then silver_products_gold_product — gold, not silver, so the same product bought at two chains counts once in a user's own stats. Personal history/inflation need no string matching at all once this is set. */
  goldProductId?: string;
}

/** One row of `GET /receipts` — a receipt plus the display names its storeId resolves to, when it does. */
export interface IReceiptSummary extends IReceipt {
  storeName?: string;
  chainName?: string;
  lineCount: number;
  /** lines that resolved to a gold product */
  matchedCount: number;
}

/** `GET /receipts` response — newest first (purchasedAt desc). `hasMore` is true when another page exists past `offset + items.length`. */
export interface IReceiptPage {
  items: IReceiptSummary[];
  limit: number;
  offset: number;
  hasMore: boolean;
}

/** A receipt line plus the gold product's canonical name, when the line resolved to one. */
export interface IReceiptLineWithProduct extends IReceiptLine {
  productName?: string;
  productNameEn?: string;
  /** the gold product's main photo */
  productImageUrl?: string;
}

/**
 * A listing an unmatched receipt line could be (`GET /receipts/:id/lines/:lineId/suggestions`):
 * the chain's listings whose name starts with the printed text the register cut short
 * ("ВИНО СТОБИ АНТИГОНА" = white, rosé or red). Closest price first.
 */
export interface IReceiptLineSuggestion {
  silverProductId: string;
  /** the chain's own listing text */
  rawString: string;
  /** the gold product's name when the listing is in gold */
  productName?: string;
  productNameEn?: string;
  productImageUrl?: string;
  goldProductId?: string;
  /** the listing's latest archived price up to the purchase date, at the receipt's store when known */
  latestPrice?: number;
  /** latestPrice equals the price on the receipt */
  priceMatches: boolean;
}

/** `GET /receipts/:id` response. */
export interface IReceiptWithLines extends IReceiptSummary {
  lines: IReceiptLineWithProduct[];
}

/** One calendar month (`YYYY-MM`, server time zone) of a user's spending, `ok` receipts only. */
export interface IMonthlySpending {
  month: string;
  total: number;
  receiptCount: number;
}

/** A product ranked by what the user spent on it, `ok` receipts only. Lines that didn't resolve to a gold product are grouped by their raw receipt text instead, so `goldProductId` is absent for those. */
export interface ITopProductSpending {
  goldProductId?: string;
  name: string;
  total: number;
  qty: number;
  lineCount: number;
}

/** `GET /receipts/spending` response. Receipts whose parseStatus isn't `ok` are left out — a total_mismatch/manual receipt is never counted as real spending. */
export interface ISpendingSummary {
  months: IMonthlySpending[];
  topProducts: ITopProductSpending[];
}
