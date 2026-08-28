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
  canonicalName: string;
  /** normalised to g / ml / count, per unitType */
  sizeValue: number;
  sizeUnit: string;
  unitType: ProductUnitTypeEnum;
  category?: string;
  imageUrl?: string;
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
