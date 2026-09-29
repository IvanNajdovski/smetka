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

/** silverProducts.brandStatus — disambiguates "no brand, confirmed" from
 *  "not resolved yet", since brandId alone can't: a null brandId used to
 *  mean either, which meant a genuinely-unbranded commodity (a raw butcher
 *  cut sold by weight) and a real, not-yet-matched brand (e.g. a raw
 *  string naming "Перутнина"/Perutnina Ptuj that brand extraction missed)
 *  were indistinguishable in an "unbranded" search — silently burying the
 *  second, actionable case under the first, much larger one. Default
 *  `Undetermined`; only ever moves to `Matched` (brandId set) or
 *  `Unbranded` (confirmed via review/classification that no producer is
 *  identifiable in the raw text) — never guessed. */
export enum BrandMatchStatusEnum {
  Matched = 'matched',
  Unbranded = 'unbranded',
  Undetermined = 'undetermined',
}

/** silverProducts.saleType — orthogonal to categoryId: a category like
 *  "Пилешко месо" genuinely contains both a raw cut sold by weight
 *  ("ГРАДИ ФАРМА ПИЛЕШКИ РЕФУС") and a cooked, ready-to-eat item
 *  ("ПИЛЕ ГРИЛ") — the category tree answers "what kind of food is this",
 *  this answers "what state is it in / how should it be compared" (a raw
 *  bulk item compares by category+price-per-kg across chains; a prepared
 *  item mostly doesn't). Default `Undetermined`, same "never guessed"
 *  discipline as BrandMatchStatusEnum. */
export enum SaleTypeEnum {
  RawBulk = 'raw_bulk',
  Prepared = 'prepared',
  Packaged = 'packaged',
  Undetermined = 'undetermined',
}

/** canonical grocery category (e.g. "Fresh Fruit", "Instant Coffee") — NOT a
 *  fixed enum, deliberately: an LLM clustering pass discovers and names
 *  these from real per-chain category strings, same design as IGoldProduct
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
 *  silverProducts, deliberately: identical clustering problem at a much
 *  smaller scale. rawString here is price_observations.description, NOT
 *  the product's own raw_string. */
export interface ICategoryAlias {
  id: string;
  chainId: string;
  rawString: string;
  categoryId: string;
  confidence: number;
  source: ProductAliasSourceEnum;
  createdAt: string;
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

/** GET /admin/catalog/products/unresolved's response shape — one
 *  silver_products row still needing a human decision on brandStatus
 *  and/or saleType (see BrandMatchStatusEnum/SaleTypeEnum). This is a
 *  review queue over silver_products directly, not the cross-chain-matched
 *  gold_products table. */
export interface IUnresolvedProduct {
  id: string;
  rawString: string;
  chainSlug: string;
  categoryName?: string;
  saleType: SaleTypeEnum;
  brandStatus: BrandMatchStatusEnum;
  /** the LLM/ingest-extracted brand-looking text, if any — the whole
   *  reason this row needs a human look rather than staying undetermined
   *  forever (e.g. "Перутнина", "Копан Голд"). */
  brandRaw?: string;
}
