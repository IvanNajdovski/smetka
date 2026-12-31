export enum ReceiptParseStatusEnum {
  Ok = 'ok',
  TotalMismatch = 'total_mismatch',
  Manual = 'manual',
}

/** `code` in the body of a refused POST /receipts, when the fault isn't the scanned code itself */
export enum ReceiptUploadErrorCodeEnum {
  /** the code's receipt number was lost and the photo doesn't show the printed one: retake the photo */
  NumberUnreadable = 'receipt_number_unreadable',
  /** 429: no more photos are read today for this account, or for anyone. The device's own text still works */
  PhotoReadsSpent = 'receipt_photo_reads_spent',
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
  /** the chain's own price for this product around the purchase (matched lines); the printed unitPrice is kept as is, and a difference is shown as a mismatch */
  listedPrice?: number;
  /** sold loose: qty and the prices are single units (sachets) of the product's pack, which has this many */
  packUnits?: number;
  vatClass: VatClassEnum;
  /** resolved via chainSku/rawString against silver_products, then silver_products_gold_product — gold, not silver, so the same product bought at two chains counts once in a user's own stats. Personal history/inflation need no string matching at all once this is set. */
  goldProductId?: string;
}

/** One row of `GET /receipts` — a receipt plus the display names its storeId resolves to, when it does. */
export interface IReceiptSummary extends IReceipt {
  storeName?: string;
  chainName?: string;
  /** the chain's mark, drawn on a dark plate when logoOnDark */
  chainLogoUrl?: string;
  chainLogoOnDark?: boolean;
  /** matched lines another chain has usually sold cheaper over the last
   *  weeks (IReceiptLineCheaper) */
  usuallyCheaperCount?: number;
  lineCount: number;
  /** lines that resolved to a gold product */
  matchedCount: number;
  /** what the same receipt would cost on the latest price day */
  worthToday?: IReceiptWorthToday;
}

/**
 * A receipt (or all of them) priced on the latest price day: each matched
 * line at today's price × its quantity; a line with no price today (and an
 * unmatched one) counts at what was paid for it, so the totals always cover
 * the whole receipt.
 */
export interface IReceiptWorthToday {
  /** the price day used (YYYY-MM-DD) */
  day: string;
  /** what was paid (the receipts' totals) */
  paid: number;
  /** at the same chain today */
  atChain: number;
  /** different products the same chain prices today */
  atChainLines: number;
  /** at the cheapest chain for each line today */
  cheapest: number;
  /** different products some chain prices today */
  cheapestLines: number;
  /** different matched products on the receipt(s); one printed twice counts once */
  matchedLines?: number;
  /** one receipt: the whole receipt at each other chain today, cheapest
   *  first (lines a chain doesn't price count at what was paid) */
  chains?: IReceiptChainToday[];
}

/** a receipt bought again at another chain today */
export interface IReceiptChainToday {
  chainId: string;
  name: string;
  slug: string;
  logoUrl?: string;
  logoOnDark?: boolean;
  total: number;
  /** different matched products this chain prices today */
  found: number;
  /** what the lines both chains price today cost less here than at the
   *  receipt's own chain today (negative: more); today against today, not
   *  against what was paid */
  saving: number;
  /** different matched products both chains price today */
  compared: number;
}

/** `GET /receipts` response — newest first (purchasedAt desc). `hasMore` is true when another page exists past `offset + items.length`. */
export interface IReceiptPage {
  items: IReceiptSummary[];
  limit: number;
  offset: number;
  hasMore: boolean;
  /** first page only: the chains the user has receipts from, for the store filter */
  chains?: IReceiptPageChain[];
}

export interface IReceiptPageChain {
  id: string;
  name: string;
}

/** `POST /receipts/:id/save` response. */
export interface ISavedReceipt extends IReceipt {
  /** products this Save put on My products (ones already there don't count) */
  addedCount: number;
}

/** A receipt line plus the gold product's canonical name, when the line resolved to one. */
export interface IReceiptLineCategory {
  id: string;
  /** Macedonian */
  name: string;
  nameEn?: string;
  nameSq?: string;
}

export interface IReceiptLineWithProduct extends IReceiptLine {
  /** the product's department (main category); only `GET /receipts/:id` sends it */
  category?: IReceiptLineCategory;
  productName?: string;
  productNameEn?: string;
  /** the gold product's main photo */
  productImageUrl?: string;
  /** a receipt's page: every chain that usually sells it cheaper, the
   *  biggest saving first */
  cheaperAt?: IReceiptLineCheaper[];
}

/**
 * A chain that has usually sold a receipt line's product for less than the
 * receipt's chain: week by week over the last weeks (each chain's median
 * store price that week), cheaper by at least 3% and 1 den in most of the
 * weeks both sold it.
 */
export interface IReceiptLineCheaper {
  chainId: string;
  name: string;
  logoUrl?: string;
  logoOnDark?: boolean;
  /** weeks it was cheaper, of the weeks both chains sold it */
  weeks: number;
  ofWeeks: number;
  /** how much less one unit cost there on those weeks, on average (den) */
  saving: number;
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
  /** Up to five most recent distinct purchase days in Skopje, newest first. */
  purchaseDays?: string[];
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
  /** every saved receipt priced today (absent with no receipts or prices) */
  worthToday?: IReceiptWorthToday;
}

/** what one month's receipts came to at one chain */
export interface IChainSpending {
  /** absent: receipts whose market isn't known */
  chain?: { id: string; name: string; slug: string; logoUrl?: string; logoOnDark?: boolean };
  total: number;
  receiptCount: number;
}

export interface ICategorySpending extends IReceiptLineCategory {
  total: number;
}

export interface IDepartmentSpending extends ICategorySpending {
  /** dearest first; what sits on the department itself is in none of them */
  subcategories: ICategorySpending[];
}

/** `GET /receipts/spending/breakdown?month=`: one Skopje calendar month of
 *  saved `ok` receipts, split by chain and by category, dearest first. */
export interface ISpendingBreakdown {
  month: string;
  total: number;
  receiptCount: number;
  chains: IChainSpending[];
  departments: IDepartmentSpending[];
  /** the part of `total` no category explains: lines without a product */
  uncategorized: number;
}

/** a product bought in a category, or one receipt line without a product (then `receiptId` says where to choose it) */
export interface ISpendingItem {
  goldProductId?: string;
  receiptId?: string;
  /** the product's Macedonian name, or the printed text */
  name: string;
  nameEn?: string;
  imageUrl?: string;
  total: number;
  qty: number;
  lineCount: number;
  /** a line's receipt */
  purchasedAt?: string;
  chainName?: string;
}

/** `GET /receipts/spending/items?month=&categoryId=`: what is behind one part
 *  of the breakdown, dearest first; without a category, the unsorted lines. */
export interface ISpendingItems {
  items: ISpendingItem[];
}

/** one week of a receipt basket priced at the chains' shelf prices */
export interface ICostWeek {
  /** the week's Monday (YYYY-MM-DD) */
  week: string;
  /** the basket's cost that week */
  total: number;
  /** matched lines that had a price that week (the rest carry their
   *  nearest known price, or what was paid when none is known) */
  priced: number;
}

/**
 * `GET /receipts/cost-over-time` (all receipts) or `?receiptId=` (one): the
 * same products in the same quantities at the same chains, week by week;
 * unmatched lines count at what was paid.
 */
export interface ICostOverTime {
  weeks: ICostWeek[];
  /** what was paid for the basket */
  paid: number;
  /** matched lines (gold product × chain) in the basket */
  lines: number;
  /** the receipt's purchase day (one receipt only) */
  purchasedOn?: string;
}

/** the user's products at one chain now against `months` ago */
export interface IChainInflationPeriod {
  months: number;
  /** rounded to one decimal; negative: cheaper now */
  changePct: number;
  /** different products the chain priced on both dates, all this rests on */
  products: number;
  /** what those cost at this chain now, and at the chains they were bought
   *  at, in whole denars; only the ones priced at both */
  totalHere: number;
  totalUsual: number;
}

export interface IChainInflation {
  chainId: string;
  name: string;
  slug: string;
  logoUrl?: string;
  logoOnDark?: boolean;
  /** the chain most was spent at */
  isUsual?: boolean;
  /** shortest first; a period with too few products to compare is left out */
  periods: IChainInflationPeriod[];
  /** periods left out because the chain's prices don't go back that far */
  noHistoryMonths: number[];
}

/** `GET /receipts/inflation-by-chain`: "if you shopped only at…", every
 *  saved receipt's products in the same quantities, chain by chain. */
export interface IInflationByChain {
  /** different matched products in the basket */
  products: number;
  chains: IChainInflation[];
}
