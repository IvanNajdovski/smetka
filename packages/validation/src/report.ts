import { z } from 'zod';

// same values as shared-types' ProductReportReasonEnum, BrandReportReasonEnum, ChainRequestKindEnum,
// ReportTargetEnum and ReportStatusEnum (this package doesn't depend on it)
export const PRODUCT_REPORT_REASONS = [
  'wrong_name', 'wrong_brand', 'wrong_image', 'wrong_size', 'wrong_category',
  'wrong_price', 'wrong_chain', 'duplicate', 'wrong_details', 'other',
] as const;
export const BRAND_REPORT_REASONS = [
  'wrong_name', 'wrong_logo', 'wrong_website', 'wrong_maker', 'wrong_description',
  'wrong_products', 'duplicate', 'other',
] as const;
export const CHAIN_REQUEST_KINDS = ['supermarket', 'pharmacy', 'drugstore', 'butcher', 'online', 'other'] as const;
const REPORT_TARGETS = ['product', 'brand', 'chain_request'] as const;
const REPORT_STATUSES = ['open', 'resolved', 'dismissed'] as const;

export const REPORT_MESSAGE_MAX = 1000;

const message = z.string().trim().max(REPORT_MESSAGE_MAX).optional();
const locale = z.enum(['mk', 'en', 'sq']).default('mk');
// a hidden field people never see: anything in it is a bot
const website = z.string().max(0).optional();

export const createProductReportSchema = z.object({
  goldProductId: z.string().uuid(),
  reasons: z.array(z.enum(PRODUCT_REPORT_REASONS)).min(1).max(10),
  chainId: z.string().uuid().optional(),
  message,
  locale,
  website,
});
export type TCreateProductReportInput = z.input<typeof createProductReportSchema>;

export const createBrandReportSchema = z.object({
  brandId: z.string().uuid(),
  reasons: z.array(z.enum(BRAND_REPORT_REASONS)).min(1).max(10),
  message,
  locale,
  website,
});
export type TCreateBrandReportInput = z.input<typeof createBrandReportSchema>;

export const CHAIN_REQUESTERS = ['shopper', 'owner'] as const;

export const createChainRequestSchema = z.object({
  requester: z.enum(CHAIN_REQUESTERS).default('shopper'),
  /** the chain or store's name */
  name: z.string().trim().min(2).max(120),
  /** how to reach the owner (email or phone); required from owners */
  contact: z.string().trim().max(200).optional(),
  storeCount: z.number().int().min(1).max(10000).optional(),
  kinds: z.array(z.enum(CHAIN_REQUEST_KINDS)).max(6).default([]),
  town: z.string().trim().max(100).optional(),
  message,
  locale,
  website,
}).refine((v) => v.requester !== 'owner' || (v.contact ?? '').length >= 5, {
  message: 'an owner needs to leave a contact',
  path: ['contact'],
});
export type TCreateChainRequestInput = z.input<typeof createChainRequestSchema>;

export const listReportsQuerySchema = z.object({
  target: z.enum(REPORT_TARGETS).default('product'),
  status: z.enum(REPORT_STATUSES).default('open'),
  /** comma list: reports with any of these reasons */
  reason: z.string().max(400).optional(),
  /** chain requests only: shopper or owner */
  requester: z.enum(CHAIN_REQUESTERS).optional(),
  search: z.string().trim().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
  offset: z.coerce.number().int().min(0).default(0),
});
export type TListReportsQueryInput = z.input<typeof listReportsQuerySchema>;

export const updateReportSchema = z.object({
  status: z.enum(REPORT_STATUSES),
});
export type TUpdateReportInput = z.infer<typeof updateReportSchema>;
