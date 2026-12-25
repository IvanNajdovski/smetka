import { ReceiptParseStatusEnum } from '@smetka/shared-types';
import type {
  IReceiptChainToday,
  IReceiptLineCategory,
  IReceiptLineWithProduct,
  IReceiptSummary,
  IReceiptWorthToday,
  IShoppingListLine,
} from '@smetka/shared-types';

// What both apps' receipt screens work out from the API's answers.

const LIST_MAX_ITEMS = 60;
const LIST_MAX_QTY = 99;

/**
 * What a receipt's `total` is. `paid`: printed, and the lines add up to it.
 * `printed`: printed, but the lines don't. `estimated`: the printed total
 * wasn't read, so the API stored the lines' sum. `unknown`: neither.
 */
export enum ReceiptTotalKindEnum {
  Paid = 'paid',
  Printed = 'printed',
  Estimated = 'estimated',
  Unknown = 'unknown',
}

export const receiptTotalKind = (
  receipt: Pick<IReceiptSummary, 'parseStatus' | 'total' | 'lineCount'>,
): ReceiptTotalKindEnum => {
  if (receipt.parseStatus === ReceiptParseStatusEnum.Ok) return ReceiptTotalKindEnum.Paid;
  if (receipt.parseStatus === ReceiptParseStatusEnum.TotalMismatch) return ReceiptTotalKindEnum.Printed;
  // manual: no total was read, or no lines were
  if (receipt.lineCount > 0) return ReceiptTotalKindEnum.Estimated;
  return receipt.total > 0 ? ReceiptTotalKindEnum.Printed : ReceiptTotalKindEnum.Unknown;
};

/**
 * The receipt at the other chains today against its own chain today, cheapest
 * first: `base` is what it costs at its own chain, a chain's `total` is that
 * less its `saving`, so a product one of the two doesn't price changes
 * nothing. Only chains sharing at least half the matched products, else a
 * total rests on a few lines. With no price at its own chain today (or no
 * known chain) the comparison is with what was paid (`isAgainstPaid`).
 */
export const receiptChainsToday = (
  worth: IReceiptWorthToday | undefined,
): { base: number; isAgainstPaid: boolean; chains: IReceiptChainToday[] } => {
  if (!worth) return { base: 0, isAgainstPaid: true, chains: [] };
  if (worth.atChainLines === 0) return { base: worth.paid, isAgainstPaid: true, chains: worth.chains ?? [] };
  const chains = (worth.chains ?? [])
    .filter((c) => c.compared > 0 && c.compared * 2 >= (worth.matchedLines ?? 0))
    .map((c) => ({ ...c, total: Math.round((worth.atChain - c.saving) * 100) / 100 }))
    .sort((a, b) => a.total - b.total || b.compared - a.compared);
  return { base: worth.atChain, isAgainstPaid: false, chains };
};

/** The other chain where the receipt costs the least today, when it's at least 1 den less than at its own chain today. */
export const bestReceiptSaving = (worth: IReceiptWorthToday | undefined): IReceiptChainToday | undefined => {
  const { isAgainstPaid, chains } = receiptChainsToday(worth);
  return !isAgainstPaid && chains[0]?.saving >= 1 ? chains[0] : undefined;
};

/** Receipts (newest first) under their months, `monthOf` giving "YYYY-MM". */
export const groupReceiptsByMonth = <T>(receipts: T[], monthOf: (receipt: T) => string): { month: string; data: T[] }[] => {
  const groups = new Map<string, T[]>();
  for (const receipt of receipts) {
    const month = monthOf(receipt);
    const group = groups.get(month);
    if (group) group.push(receipt);
    else groups.set(month, [receipt]);
  }
  return [...groups].map(([month, data]) => ({ month, data }));
};

/** Whether receiptAdditions leaves some matched lines out for being weighed, so the screen can say so. */
export const hasWeighedLines = (lines: IReceiptLineWithProduct[]): boolean =>
  lines.some((line) => Boolean(line.goldProductId) && !Number.isInteger(line.qty));

/**
 * A receipt's matched products a list doesn't have yet, to buy again. Only
 * whole quantities fit a list line, so weighed goods are left out; lines
 * already on the list stay as they are.
 */
export const receiptAdditions = (lines: IReceiptLineWithProduct[], items: { id: string }[]): IShoppingListLine[] => {
  const existing = new Set(items.map((i) => i.id));
  const additions = new Map<string, IShoppingListLine>();
  for (const line of lines) {
    const id = line.goldProductId;
    if (!id || existing.has(id) || !Number.isInteger(line.qty) || line.qty <= 0) continue;
    // single sachets go on the list as the pack they came from
    const qty = (additions.get(id)?.qty ?? 0) + Math.ceil(line.qty / (line.packUnits ?? 1));
    if (qty > LIST_MAX_QTY) {
      existing.add(id);
      additions.delete(id);
      continue;
    }
    additions.set(id, {
      id,
      name: line.productName ?? line.rawString,
      nameEn: line.productNameEn,
      imageUrl: line.productImageUrl,
      qty,
      checked: false,
      addedAt: Date.now(),
    });
  }
  return [...additions.values()].slice(0, Math.max(0, LIST_MAX_ITEMS - items.length));
};

export interface IReceiptLineGroup<TLine> {
  /** the category's id, `other` for lines without one */
  key: string;
  category?: IReceiptLineCategory;
  lines: TLine[];
  /** what these lines cost together */
  total: number;
}

/** A receipt's lines by department, the one most was spent on first; lines without one last. */
export const groupLinesByCategory = <TLine extends Pick<IReceiptLineWithProduct, 'category' | 'lineTotal'>>(
  lines: TLine[],
): IReceiptLineGroup<TLine>[] => {
  const groups = new Map<string, IReceiptLineGroup<TLine>>();
  for (const line of lines) {
    const key = line.category?.id ?? 'other';
    const group = groups.get(key) ?? { key, category: line.category, lines: [], total: 0 };
    group.lines.push(line);
    group.total = Math.round((group.total + line.lineTotal) * 100) / 100;
    groups.set(key, group);
  }
  return [...groups.values()].sort(
    (a, b) => Number(!a.category) - Number(!b.category) || b.total - a.total,
  );
};
