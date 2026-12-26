/** the automatic matching step that found a receipt line's product (`receipt_lines.matched_by`), in the order tried */
export enum ReceiptMatchStepEnum {
  Sku = 'sku',
  Name = 'name',
  Script = 'script',
  Near = 'near',
  Prefix = 'prefix',
  Contained = 'contained',
  Abbreviation = 'abbreviation',
  Latin = 'latin',
  Lookalike = 'lookalike',
  Fuzzy = 'fuzzy',
  /** a listing was found, but it isn't in the catalog (gold) yet */
  NotInCatalog = 'not_in_catalog',
  None = 'none',
}
