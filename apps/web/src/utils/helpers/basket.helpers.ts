/** a list's lines as one sortable string ("id:qty,..."), to tell when the saved copy has caught up */
export const basketSignature = (lines: { id: string; qty: number }[]): string =>
  lines
    .map((line) => `${line.id}:${line.qty}`)
    .sort()
    .join(',');
