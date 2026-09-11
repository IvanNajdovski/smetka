// parses free-form size text ("500ml", "1kg", "0.5l", "330g") into the
// { sizeValue, sizeUnit } shape products.sizeValue/sizeUnit are stored in
// (grams/millilitres, never kg/l) — see catalog-admin.service.ts's
// IListProductsParams comment. Returns undefined for anything that doesn't
// parse, so the caller can fall back to no size filter.
export interface IParsedSizeFilter {
  sizeValue: number;
  sizeUnit: string;
}

const UNIT_TO_BASE: Record<string, { unit: string; multiplier: number }> = {
  kg: { unit: 'g', multiplier: 1000 },
  g: { unit: 'g', multiplier: 1 },
  l: { unit: 'ml', multiplier: 1000 },
  ml: { unit: 'ml', multiplier: 1 },
};

export const parseSizeFilter = (input: string): IParsedSizeFilter | undefined => {
  const match = input.trim().toLowerCase().match(/^(\d+(?:[.,]\d+)?)\s*(kg|g|l|ml)$/);
  if (!match) return undefined;

  const [, rawValue, rawUnit] = match;
  const value = Number(rawValue.replace(',', '.'));
  if (!Number.isFinite(value)) return undefined;

  const { unit, multiplier } = UNIT_TO_BASE[rawUnit];
  return { sizeValue: value * multiplier, sizeUnit: unit };
};
