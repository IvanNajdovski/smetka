export const SIZE_UNIT_OPTIONS = [
  { value: '', label: '— none —' },
  { value: 'g', label: 'g' },
  { value: 'kg', label: 'kg' },
  { value: 'ml', label: 'ml' },
  { value: 'count', label: 'pieces' },
];

/** a unit's unit_type, sent with it */
export const UNIT_TYPE_OF: Record<string, 'weight' | 'volume' | 'count'> = {
  g: 'weight',
  kg: 'weight',
  ml: 'volume',
  count: 'count',
};

export const SALE_TYPE_OPTIONS = [
  { value: 'packaged', label: 'Packaged' },
  { value: 'raw_bulk', label: 'Loose / by weight' },
  { value: 'prepared', label: 'Prepared in store' },
  { value: 'undetermined', label: 'Undetermined' },
];
