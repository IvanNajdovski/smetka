import type { IDepartmentSpending, ISpendingBreakdown, ISpendingItem } from '@smetka/shared-types';

export interface ISpendingChainRow {
  id: string | null;
  name: string;
  slug: string;
  logo_url: string | null;
  logo_on_dark: boolean | null;
  total: number;
  receipts: number;
}

export interface ISpendingCategoryRow {
  id: string;
  name: string;
  name_en: string | null;
  name_sq: string | null;
  department_id: string;
  department: string;
  department_en: string | null;
  department_sq: string | null;
  total: number;
}

const cents = (amount: number) => Math.round(amount * 100) / 100;

/** GET /receipts/spending/breakdown from its two result sets, both dearest first */
export const buildSpendingBreakdown = (
  month: string,
  chainRows: ISpendingChainRow[],
  categoryRows: ISpendingCategoryRow[],
): ISpendingBreakdown => {
  const total = cents(chainRows.reduce((sum, row) => sum + row.total, 0));
  const departments = new Map<string, IDepartmentSpending>();
  for (const row of categoryRows) {
    const department = departments.get(row.department_id) ?? {
      id: row.department_id,
      name: row.department,
      nameEn: row.department_en ?? undefined,
      nameSq: row.department_sq ?? undefined,
      total: 0,
      subcategories: [],
    };
    departments.set(row.department_id, department);
    department.total = cents(department.total + row.total);
    if (row.id !== row.department_id)
      department.subcategories.push({
        id: row.id,
        name: row.name,
        nameEn: row.name_en ?? undefined,
        nameSq: row.name_sq ?? undefined,
        total: cents(row.total),
      });
  }
  const categorized = [...departments.values()].reduce((sum, d) => sum + d.total, 0);
  return {
    month,
    total,
    receiptCount: chainRows.reduce((sum, row) => sum + row.receipts, 0),
    chains: chainRows.map((row) => ({
      chain: row.id
        ? {
            id: row.id,
            name: row.name,
            slug: row.slug,
            logoUrl: row.logo_url ?? undefined,
            logoOnDark: row.logo_on_dark || undefined,
          }
        : undefined,
      total: cents(row.total),
      receiptCount: row.receipts,
    })),
    departments: [...departments.values()].sort((a, b) => b.total - a.total),
    // a receipt's total is rounded (KAM) or has a discount: never below 0
    uncategorized: Math.max(0, cents(total - categorized)),
  };
};

export interface ISpendingItemRow {
  gold_product_id: string | null;
  name: string;
  name_en: string | null;
  image_url: string | null;
  total: number;
  qty: number;
  lines: number;
  // a single line only
  receipt_id?: string;
  purchased_at?: Date | string;
  chain?: string | null;
}

export const toSpendingItem = (row: ISpendingItemRow): ISpendingItem => ({
  goldProductId: row.gold_product_id ?? undefined,
  receiptId: row.receipt_id,
  name: row.name,
  nameEn: row.name_en ?? undefined,
  imageUrl: row.image_url ?? undefined,
  total: cents(row.total),
  qty: row.qty,
  lineCount: row.lines,
  purchasedAt: row.purchased_at ? new Date(row.purchased_at).toISOString() : undefined,
  chainName: row.chain ?? undefined,
});
