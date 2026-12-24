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

/** what each kind means and what usually settles it */
export const AUDIT_KIND_HINTS: Record<string, string> = {
  price_outlier: 'One chain’s price is far from the others. Often another size or product; sometimes only a promotion. Split the listing off if it’s a different product.',
  unit_price: 'One chain seems to price a single piece, the others a pack. Check the size, or split that listing off.',
  word_conflict: 'The chains’ names disagree on a word that matters (a flavour, a type). Split off the listing that’s another variant.',
  brand_mismatch: 'A listing’s own text names another brand. Split it off, or correct its brand on the listing.',
  size_conflict: 'The listings’ sizes differ. Correct the size, or split the odd one off.',
  code_conflict: 'One chain has two different codes here, so probably two products. Split one off.',
  category_split: 'The chains file it under different categories. Choose the right one, or split off a listing that’s another product.',
  same_name: 'Two products have the same name. Merge them if the variant and size match.',
  near_duplicate: 'Two products have almost the same name. Merge them only if the variant and size match.',
  line_split: 'A brand and its product line each hold listings of the other. Move the line’s listings to one brand.',
};

/** kinds about two products, which a merge settles (line_split: its likeliest duplicate pair) */
export const AUDIT_PAIR_KINDS = ['same_name', 'near_duplicate', 'line_split'];
