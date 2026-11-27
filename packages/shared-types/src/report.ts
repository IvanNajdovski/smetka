import type { IPage } from './admin-data';

/** What a visitor's report is about (site_reports, migration 0077). */
export enum ReportTargetEnum {
  Product = 'product',
  Brand = 'brand',
  /** "Store missing? Request it": a shopper or the owner asking for a chain */
  ChainRequest = 'chain_request',
}

/** Reasons a visitor can tick on a product's "Report a problem". */
export enum ProductReportReasonEnum {
  WrongName = 'wrong_name',
  WrongBrand = 'wrong_brand',
  WrongImage = 'wrong_image',
  WrongSize = 'wrong_size',
  WrongCategory = 'wrong_category',
  WrongPrice = 'wrong_price',
  /** listed at a chain that doesn't sell it */
  WrongChain = 'wrong_chain',
  /** the same product shown twice */
  Duplicate = 'duplicate',
  WrongDetails = 'wrong_details',
  Other = 'other',
}

/** Reasons a visitor can tick on a brand page's "Report a problem". */
export enum BrandReportReasonEnum {
  WrongName = 'wrong_name',
  WrongLogo = 'wrong_logo',
  WrongWebsite = 'wrong_website',
  WrongMaker = 'wrong_maker',
  WrongDescription = 'wrong_description',
  /** a product here belongs to another brand */
  WrongProducts = 'wrong_products',
  Duplicate = 'duplicate',
  Other = 'other',
}

/** What kind of store a chain request is for (kept in site_reports.reasons). */
export enum ChainRequestKindEnum {
  Supermarket = 'supermarket',
  Pharmacy = 'pharmacy',
  Drugstore = 'drugstore',
  Butcher = 'butcher',
  Online = 'online',
  Other = 'other',
}

/** Who sent a chain request. */
export enum ChainRequesterEnum {
  /** shops there */
  Shopper = 'shopper',
  /** owns or runs it */
  Owner = 'owner',
}

export enum ReportStatusEnum {
  Open = 'open',
  Resolved = 'resolved',
  Dismissed = 'dismissed',
}

/** One report as the admin's Reports page lists it. */
export interface IReport {
  id: string;
  target: ReportTargetEnum;
  /** null once the product or brand was merged away or deleted */
  goldProductId: string | null;
  brandId: string | null;
  /** the product's or brand's name when it was reported */
  targetName: string;
  /** the product's or brand's current name, when it still exists */
  currentName: string | null;
  imageUrl: string | null;
  reasons: string[];
  message: string | null;
  /** a chain request's town, when given */
  town: string | null;
  /** a chain request's sender: shopper or owner */
  requester: ChainRequesterEnum | null;
  /** a chain request's contact (email or phone), asked of owners */
  contact: string | null;
  storeCount: number | null;
  chainId: string | null;
  chainName: string | null;
  locale: string;
  status: ReportStatusEnum;
  createdAt: string;
  resolvedAt: string | null;
}

export interface IReportPage extends IPage<IReport> {
  /** open reports per target, for the tab counts */
  open: Record<ReportTargetEnum, number>;
  /** reports per reason under the current target and status, for the chips */
  reasons: Record<string, number>;
}
