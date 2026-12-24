import type { IGoldWarning } from './gold-audit';
import type { IGoldProductImage } from './gold-product';
import type { GoldStatusEnum, SetKindEnum } from './gold-product';
import type { BrandMatchStatusEnum, SaleTypeEnum } from './product';

/** one page of an admin list, paged in SQL: `total` counts every row the
 *  query matches, not just this page */
export interface IPage<T> {
  items: T[];
  total: number;
}

/** one page of an admin data list, plus how many rows each quick filter
 *  would leave (given the same search and other filters) */
export interface IAdminPage<T, F extends string = string> {
  items: T[];
  total: number;
  filterCounts: Partial<Record<F, number>>;
}

/** Silver page quick filters */
export enum SilverAdminFilterEnum {
  NoSize = 'noSize',
  NoEnglish = 'noEnglish',
  NoBrand = 'noBrand',
  NoCategory = 'noCategory',
  NameFlagged = 'nameFlagged',
  EnglishFlagged = 'englishFlagged',
  NotInGold = 'notInGold',
  CheckFlagged = 'checkFlagged',
  /** not shown in the app yet: its listing check is pending or flagged */
  Unreleased = 'unreleased',
}

/** Gold page quick filters */
export enum GoldAdminFilterEnum {
  NoImage = 'noImage',
  /** an image staged for replacing, or from a blocked source */
  CopyrightConflict = 'copyrightConflict',
  /** a search-found image saved without its source page */
  UnknownSource = 'unknownSource',
  /** a photo from a chain's web shop, kept while the chains are asked */
  ChainPhoto = 'chainPhoto',
  Pending = 'pending',
  NoEnglish = 'noEnglish',
  NoBrand = 'noBrand',
  NoCategory = 'noCategory',
  NoSize = 'noSize',
  SingleListing = 'singleListing',
  ThreePlusChains = 'threePlusChains',
  FlaggedMember = 'flaggedMember',
  /** the nightly audit has an open finding on it */
  HasWarning = 'hasWarning',
}

/** Manufacturers page quick filters */
export enum ManufacturerAdminFilterEnum {
  NoWebsite = 'noWebsite',
  NoLogo = 'noLogo',
  NoEnglish = 'noEnglish',
  NoBrands = 'noBrands',
  /** none of its brands is on a released gold product yet */
  Unreleased = 'unreleased',
}

/** Chains page quick filters */
export enum ChainAdminFilterEnum {
  Disabled = 'disabled',
  NoLogo = 'noLogo',
  /** no released gold product has a listing of this chain yet */
  Unreleased = 'unreleased',
}

/** Brands page quick filters */
export enum BrandAdminFilterEnum {
  NoWebsite = 'noWebsite',
  NoLogo = 'noLogo',
  NoImage = 'noImage',
  LogoPending = 'logoPending',
  CheckRelated = 'checkRelated',
  NoManufacturer = 'noManufacturer',
  NoEnglish = 'noEnglish',
  /** on no released gold product yet (new brands: on pending gold, or none) */
  Unreleased = 'unreleased',
}

export enum SilverCheckStatusEnum {
  Legacy = 'legacy',
  Pending = 'pending',
  Checked = 'checked',
  Flagged = 'flagged',
  OutOfScope = 'out_of_scope',
}

export interface IAdminSilverRow {
  id: string;
  chainId: string;
  chainSlug: string;
  chainName: string;
  rawString: string;
  canonicalName: string;
  canonicalNameEn?: string;
  brandId?: string;
  brandName?: string;
  brandStatus: BrandMatchStatusEnum;
  categoryId?: string;
  categoryName?: string;
  departmentName?: string;
  sizeValue?: number;
  sizeUnit?: string;
  unitType?: string;
  packageSize?: number;
  checkStatus?: SilverCheckStatusEnum;
  goldProductId?: string;
  goldName?: string;
  /** why the Macedonian / English name wants a person (null = fine) */
  nameReview?: string;
  englishReview?: string;
}

/** a listing's latest price at one store */
export interface IAdminStorePrice {
  storeName: string;
  city: string;
  price: number;
  regularPrice?: number;
  isPromo: boolean;
  /** first day of the unchanged span (yyyy-mm-dd) */
  since: string;
  /** last day seen at that price */
  until: string;
}

export interface IAdminSilverDetail extends IAdminSilverRow {
  variant?: string;
  packaging?: string;
  saleType: SaleTypeEnum;
  barcode?: string;
  chainSku?: string;
  bonusValue?: number;
  setKind?: SetKindEnum;
  checkBlockers?: string[];
  createdAt: string;
  createdByModel?: string;
  updatedAt?: string;
  updatedByModel?: string;
  prices: IAdminStorePrice[];
}

export interface IAdminGoldRow {
  id: string;
  canonicalName: string;
  canonicalNameEn?: string;
  brandId?: string;
  brandName?: string;
  categoryId?: string;
  categoryName?: string;
  departmentName?: string;
  sizeValue?: number;
  sizeUnit?: string;
  unitType?: string;
  packageSize: number;
  imageUrl?: string;
  status: GoldStatusEnum;
  releaseBlockers?: string[];
  chainCount: number;
  listingCount: number;
  /** every image, in display order: the gold list's thumbnails */
  gallery?: IAdminGoldImage[];
  /** open audit findings, one per kind, newest first (the list only) */
  warnings?: IGoldWarning[];
}

/** one image on a gold list row (remove it by id) */
export interface IAdminGoldImage {
  id: string;
  url: string;
}

export interface IAdminGoldMember {
  silverProductId: string;
  chainSlug: string;
  chainName: string;
  rawString: string;
  canonicalName: string;
  brandName?: string;
  sizeValue?: number;
  sizeUnit?: string;
  /** 'manual' = a person's link, never undone by a cleanup */
  source: string;
  checkStatus?: SilverCheckStatusEnum;
  checkBlockers?: string[];
  minPrice?: number;
  maxPrice?: number;
}

export interface IAdminGoldDetail extends IAdminGoldRow {
  variant?: string;
  saleType: SaleTypeEnum;
  bonusValue?: number;
  setKind?: SetKindEnum;
  barcodes: string[];
  images: IGoldProductImage[];
  members: IAdminGoldMember[];
  /** what this pack holds, in order (empty for a plain product) */
  packItems: IAdminGoldPackItem[];
  /** the packs that list this product among their contents */
  inPacks: IAdminGoldPackRef[];
}

/** one contents line of a pack, as the seller printed it, and the product it is */
export interface IAdminGoldPackItem {
  id: string;
  label: string;
  quantity: number;
  position: number;
  sourceUrl?: string;
  item?: IAdminGoldPackRef;
}

export interface IAdminGoldPackRef {
  id: string;
  canonicalName: string;
  imageUrl?: string;
}

/** what a link would change, shown before saving */
export interface IAdminLinkCheck {
  /** the listing's size or brand family differs from the product's */
  warnings: string[];
  /** the gold product the listing is in now, if any */
  fromGoldId?: string;
  fromGoldName?: string;
  /** the listing is its product's only one: a merge is the move */
  needsMerge: boolean;
}
