import type { ILandingDepartmentRef } from '@smetka/shared-types';

export interface IDepartmentGroup<TItem> {
  /** the department's id, `other` for products without one */
  key: string;
  department?: ILandingDepartmentRef;
  items: TItem[];
  /** what these cost together, unset while one of them has no price */
  total?: number;
}

/** Shopping's products by department, in name order (a changed quantity never
 *  moves a group), the ones without a department last. `products` is the list
 *  prices answer: it knows the department of a product just added. */
export const groupByDepartment = <TItem extends { id: string; qty: number; department?: ILandingDepartmentRef }>(
  items: readonly TItem[],
  products: readonly { goldProductId: string; department?: ILandingDepartmentRef }[] | undefined,
  priceOf: (id: string) => number | undefined,
  nameOf: (department: ILandingDepartmentRef) => string,
): IDepartmentGroup<TItem>[] => {
  const known = new Map((products ?? []).map((p) => [p.goldProductId, p.department]));
  const groups = new Map<string, IDepartmentGroup<TItem>>();
  for (const item of items) {
    const department = known.get(item.id) ?? item.department;
    const key = department?.id ?? 'other';
    const group = groups.get(key) ?? { key, department, items: [], total: 0 };
    const price = priceOf(item.id);
    group.items.push(item);
    group.total =
      price === undefined || group.total === undefined
        ? undefined
        : Math.round((group.total + price * item.qty) * 100) / 100;
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) =>
    a.department && b.department
      ? nameOf(a.department).localeCompare(nameOf(b.department))
      : Number(!a.department) - Number(!b.department),
  );
};
