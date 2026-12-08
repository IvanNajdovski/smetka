/** services/ingest/audit_gold_findings.py's kinds, as the chips and cards name them */
export const AUDIT_KIND_LABELS: Record<string, string> = {
  price_outlier: 'price far off',
  unit_price: 'priced per unit',
  word_conflict: 'words disagree',
  brand_mismatch: 'another brand named',
  size_conflict: 'sizes differ',
  code_conflict: 'chain codes differ',
  category_split: 'categories split',
  same_name: 'same name twice',
  near_duplicate: 'near duplicate',
  line_split: 'line split across brands',
};

/** kinds about two products, which a merge settles (line_split: its likeliest duplicate pair) */
export const AUDIT_PAIR_KINDS = ['same_name', 'near_duplicate', 'line_split'];
