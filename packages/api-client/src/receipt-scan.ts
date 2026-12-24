import type { IMonthlySpending, IReceiptWithLines } from '@smetka/shared-types';

// What both apps' receipt scan and spending screens work out for themselves.

/** a scan's matched products are folded away when there are more than this */
export const MATCHED_OPEN_MAX = 5;

/** which matched products Save puts on My products: all but `except`, or none but `except` */
export interface IFollowPick {
  isAll: boolean;
  except: string[];
}

export const FOLLOW_ALL: IFollowPick = { isAll: true, except: [] };

export const isPicked = (pick: IFollowPick, id: string): boolean => pick.isAll !== pick.except.includes(id);

export const togglePicked = (pick: IFollowPick, id: string): IFollowPick => ({
  ...pick,
  except: pick.except.includes(id) ? pick.except.filter((x) => x !== id) : [...pick.except, id],
});

/** A scan's lines as Review shows them: the ones still without a product, and the products with how many are picked. */
export const scanReview = (receipt: Pick<IReceiptWithLines, 'lines'> | undefined, pick: IFollowPick) => {
  const lines = receipt?.lines ?? [];
  const productIds = [...new Set(lines.map((l) => l.goldProductId).filter((id): id is string => Boolean(id)))];
  const notFollowed = productIds.filter((id) => !isPicked(pick, id));
  return {
    unmatched: lines.filter((l) => !l.goldProductId),
    matched: lines.filter((l) => l.goldProductId),
    productCount: productIds.length,
    pickedCount: productIds.length - notFollowed.length,
    notFollowed,
  };
};

/** Review's lines without a product: one is open at a time */
export interface ILineReview {
  /** the line the user opened; null after they closed one, undefined before any choice */
  openId?: string | null;
  /** lines the user closed or moved on from, not opened again by themselves */
  passed: string[];
}

export const REVIEW_START: ILineReview = { passed: [] };

/**
 * The open line: the user's own choice while it has no product, otherwise the
 * first one they haven't passed, so a pick opens the next line by itself. It
 * doesn't go by what follows the picked line: a refetch can reorder them.
 */
export const openReviewLine = ({ openId, passed }: ILineReview, unmatchedIds: string[]): string | undefined => {
  if (openId === null) return undefined;
  if (openId !== undefined && unmatchedIds.includes(openId)) return openId;
  return unmatchedIds.find((id) => !passed.includes(id));
};

export const toggleReviewLine = (review: ILineReview, unmatchedIds: string[], id: string): ILineReview => {
  const open = openReviewLine(review, unmatchedIds);
  const passed = open === undefined || review.passed.includes(open) ? review.passed : [...review.passed, open];
  return { openId: open === id ? null : id, passed };
};

/**
 * How far a receipt's lines are from its printed total: `gap` is positive
 * when the lines come to less (something wasn't read), negative when to more.
 */
export const receiptGap = (receipt: Pick<IReceiptWithLines, 'lines' | 'total'>): { linesTotal: number; gap: number } => {
  const linesTotal = Math.round(receipt.lines.reduce((acc, l) => acc + l.lineTotal, 0) * 100) / 100;
  return { linesTotal, gap: Math.round((receipt.total - linesTotal) * 100) / 100 };
};

const SPENDING_COLUMNS = 12;

const previousMonth = (month: string): string => {
  const [year, number] = month.split('-').map(Number);
  return number === 1 ? `${year - 1}-12` : `${year}-${String(number - 1).padStart(2, '0')}`;
};

export interface ISpendingColumn extends IMonthlySpending {
  /** of the dearest month shown, 0 to 1 */
  share: number;
  /** the month before it, when it has receipts */
  previousTotal?: number;
  /** against the month before, rounded percent */
  changePct?: number;
}

/** Spending month by month up to `current` ("2026-12"), at most a year, oldest first; months without a receipt are 0. */
export const spendingColumns = (months: IMonthlySpending[], current: string): ISpendingColumn[] => {
  const byMonth = new Map(months.map((m) => [m.month, m]));
  const oldest = months.map((m) => m.month).sort()[0] ?? current;
  const shown: string[] = [current];
  while (shown[0] > oldest && shown.length < SPENDING_COLUMNS) shown.unshift(previousMonth(shown[0]));
  const max = Math.max(0, ...shown.map((m) => byMonth.get(m)?.total ?? 0));
  return shown.map((month) => {
    const { total, receiptCount } = byMonth.get(month) ?? { total: 0, receiptCount: 0 };
    const previousTotal = byMonth.get(previousMonth(month))?.total;
    return {
      month,
      total,
      receiptCount,
      share: max > 0 ? total / max : 0,
      previousTotal,
      changePct: previousTotal ? Math.round(((total - previousTotal) / previousTotal) * 100) : undefined,
    };
  });
};
