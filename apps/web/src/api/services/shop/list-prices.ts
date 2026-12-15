// GET /landing/products accepts more IDs than it returns in a single page.
export const PRICE_PAGE_SIZE = 60;
export function priceBatches(ids: string[]) {
  const unique = [...new Set(ids)];
  const batches: string[][] = [];
  for (let start = 0; start < unique.length; start += PRICE_PAGE_SIZE) {
    batches.push(unique.slice(start, start + PRICE_PAGE_SIZE));
  }
  return batches;
}

export function estimatePrices(items: { id: string; qty: number }[], prices: ReadonlyMap<string, number | undefined>) {
  let subtotal = 0;
  let priced = 0;
  for (const item of items) {
    const price = prices.get(item.id);
    if (price == null) continue;
    subtotal += price * item.qty;
    priced++;
  }
  return { subtotal, priced };
}
