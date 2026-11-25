/** "2× 500 ml", "1 kg", or undefined for no size (admin tables) */
export const sizeText = (sizeValue?: number, sizeUnit?: string, packageSize?: number): string | undefined => {
  if (sizeValue == null) return undefined;
  const unit = sizeUnit === 'count' ? 'pcs' : (sizeUnit ?? '');
  return `${(packageSize ?? 1) > 1 ? `${packageSize}× ` : ''}${sizeValue} ${unit}`.trim();
};

/** the list's chosen quick filters plus one a view always applies */
export const withFixedFilter = (filter: string | undefined, fixed: string | undefined): string | undefined =>
  [filter, fixed].filter(Boolean).join(',') || undefined;
