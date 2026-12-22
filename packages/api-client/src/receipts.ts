import { ReceiptParseStatusEnum } from '@smetka/shared-types';
import type {
  IReceiptChainToday,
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
 * The one other chain where the receipt's products cost the least today
 * against its own chain today (never against what was paid then). Only
 * products both price count, and they must be at least half the matched
 * ones, else the claim would rest on a few lines.
 */
export const bestReceiptSaving = (worth: IReceiptWorthToday | undefined): IReceiptChainToday | undefined => {
  const matched = worth?.matchedLines ?? 0;
  return (worth?.chains ?? [])
    .filter((c) => c.saving >= 1 && c.compared > 0 && c.compared * 2 >= matched)
    .sort((a, b) => b.saving - a.saving || b.compared - a.compared)[0];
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
    const qty = (additions.get(id)?.qty ?? 0) + line.qty;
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
