export enum ProductUnitTypeEnum {
  Weight = 'weight',
  Volume = 'volume',
  Count = 'count',
}

export enum ProductAliasSourceEnum {
  Auto = 'auto',
  Manual = 'manual',
  UserCorrection = 'user_correction',
}

export interface IProduct {
  id: string;
  brand?: string;
  /** native-language (Macedonian Cyrillic) name — this is the North
   *  Macedonia market, never translated. */
  canonicalName: string;
  /** English rendering, nullable — added alongside canonicalName, not
   *  instead of it. Not backfilled for products matched before this field
   *  existed. */
  canonicalNameEn?: string;
  /** normalised to g / ml / count, per unitType. Nullable as a set (never
   *  just one of the three) — real raw strings sometimes have no parseable
   *  size at all (gift vouchers, items dimensioned in cm). */
  sizeValue?: number;
  sizeUnit?: string;
  unitType?: ProductUnitTypeEnum;
  /** e.g. 8 for an "8X15ГР" multipack — sizeValue is the PER-UNIT size (15),
   *  not the multiplied total; undefined means not a multipack, never 1. */
  packageCount?: number;
  /** only set for alcoholic drinks */
  alcoholPct?: number;
  /** raw passthrough of whichever contributing chain's own description text
   *  happened to create this product — kept for debugging/audit, NOT the
   *  canonical category (categoryId is). */
  category?: string;
  /** nullable — only chains with real per-chain category text ever
   *  originate a classification; see services/ingest/CLAUDE.md's
   *  categorize.py section for which chains and why, and how a
   *  category-less-chain's alias (e.g. KAM) still inherits this for free
   *  once cross-chain product matching links it to a classified sibling. */
  categoryId?: string;
  imageUrl?: string;
  /** real EAN/UPC — a GLOBAL identifier, unlike IProductAlias.chainSku
   *  (chain-local). Never present in MK's own price-list data or receipts;
   *  the intended source is matching against services/ingest's RS-sourced
   *  data, which has 100% real EAN coverage, for products MK and RS share. */
  barcode?: string;
}

/** canonical grocery category (e.g. "Fresh Fruit", "Instant Coffee") — NOT a
 *  fixed enum, deliberately: an LLM clustering pass discovers and names
 *  these from real per-chain category strings, same design as IProduct
 *  itself, rather than a taxonomy hand-guessed in advance. */
export interface ICategory {
  id: string;
  /** native-language (Macedonian Cyrillic) name, never translated. */
  name: string;
  /** English rendering, nullable, added alongside name not instead of it. */
  nameEn?: string;
  /** undefined means this IS a main/top-level category; set means this is
   *  a subcategory under that main one. Two levels in practice. */
  parentId?: string;
  createdAt: string;
}

/** maps one chain's raw category/description string to a canonical
 *  category — same (chainId, rawString) -> canonical-row shape as
 *  IProductAlias, deliberately: identical clustering problem at a much
 *  smaller scale. rawString here is price_observations.description (or
 *  IProduct.category, same text), NOT the product's own raw_string. */
export interface ICategoryAlias {
  id: string;
  chainId: string;
  rawString: string;
  categoryId: string;
  confidence: number;
  source: ProductAliasSourceEnum;
  createdAt: string;
}

/** maps one chain's raw catalogue/receipt string to a canonical product. UNIQUE(chainId, rawString) is the lookup that makes matching cheap — never recompute a string once aliased. */
export interface IProductAlias {
  id: string;
  chainId: string;
  rawString: string;
  /** e.g. Vero "J6301170" — nullable, not every chain's raw string carries a SKU */
  chainSku?: string;
  productId: string;
  confidence: number;
  source: ProductAliasSourceEnum;
  createdAt: string;
}

/** one member product's real per-chain raw string(s) — the text an admin
 *  actually needs to judge a merge/category assignment by, since
 *  IProduct.canonicalName is already-normalized and can paper over a real
 *  difference. Shared by the merge-review and catalog-admin response
 *  shapes rather than redefined per module. */
export interface IProductAliasSummary {
  id: string;
  chainSlug: string;
  rawString: string;
  /** this alias's OWN latest observed price (not the product's aggregate
   *  price) — lets an admin compare per-chain prices side by side when
   *  judging a merge/attach, the way this session's manual Кожувчанка
   *  corrections needed to. null if never observed. */
  price: string | null;
}

/** a product hydrated with its per-chain raw aliases and latest observed
 *  price (not a full history — just enough to sanity-check "is this the
 *  same real item"). Shared shape: merge-review's candidate members, and
 *  catalog-admin's category/search product listings, are both this. */
export interface IProductWithAliases extends IProduct {
  aliases: IProductAliasSummary[];
  price: string | null;
}

/** GET /admin/catalog/categories' response shape — a category with a live
 *  product count and its nested subcategories, for a browse/select UI.
 *  Two levels in practice (a subcategory's own subcategories are always
 *  empty), matching ICategory.parentId's two-level design. */
export interface ICategoryTreeNode extends ICategory {
  /** direct product count for this exact category row; a main-category
   *  row's own count does NOT include its subcategories' counts — sum
   *  subcategories[].productCount separately if a rolled-up total is
   *  needed, so the UI can show both numbers distinctly. */
  productCount: number;
  subcategories: ICategoryTreeNode[];
}

/** GET /admin/catalog/categories/:id/suggestions' response shape — a
 *  product NOT currently in the category, suggested because it's textually
 *  close to one that IS (matchedProduct), via pg_trgm similarity. Never
 *  auto-applied — an admin accepts (PATCH .../category) or dismisses. */
export interface ICategorySuggestion {
  product: IProductWithAliases;
  matchedProduct: IProduct;
  score: number;
}

/** GET /admin/catalog/products/:id/similar's response shape — a product
 *  NOT already merged with this one, found by trigram distance on
 *  canonicalName, REGARDLESS of category (unlike suggestions above, which
 *  are scoped to one category) — the point is surfacing cross-category
 *  duplicates that browsing-by-category would never put side by side.
 *  Never auto-applied; an admin merges or ignores each candidate. */
export interface ISimilarProduct {
  product: IProductWithAliases;
  score: number;
}
