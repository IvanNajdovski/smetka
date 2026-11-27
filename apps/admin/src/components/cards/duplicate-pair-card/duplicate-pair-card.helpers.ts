import type { IGoldProduct } from '@smetka/shared-types';

/** "6 x 49 g", "250 ml", or "no size" */
export const sizeLabel = (g: Pick<IGoldProduct, 'sizeValue' | 'sizeUnit' | 'packageSize'>): string => {
  if (g.sizeValue === undefined || g.sizeValue === null || !g.sizeUnit) return 'no size';
  const value = `${Number(g.sizeValue).toLocaleString()} ${g.sizeUnit}`;
  return g.packageSize > 1 ? `${g.packageSize} x ${value}` : value;
};
