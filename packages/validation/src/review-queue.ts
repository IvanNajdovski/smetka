import { z } from 'zod';

// /admin/to-review: settle a gold product's category conflict by picking
// the subcategory every listing (and the gold product) gets
export const resolveCategoryConflictSchema = z.object({
  categoryId: z.string().uuid(),
});
export type TResolveCategoryConflictInput = z.infer<typeof resolveCategoryConflictSchema>;

// /admin/to-review: accept a flagged English name as it is (no
// canonicalNameEn) or replace it; either way the review flag is cleared
export const resolveEnglishNameSchema = z.object({
  canonicalNameEn: z.string().trim().min(1).max(400).optional(),
});
export type TResolveEnglishNameInput = z.infer<typeof resolveEnglishNameSchema>;

// /admin/to-review: accept a flagged Macedonian name as it is (no
// canonicalName) or replace it; either way the review flag is cleared
export const resolveProductNameSchema = z.object({
  canonicalName: z.string().trim().min(1).max(400).optional(),
});
export type TResolveProductNameInput = z.infer<typeof resolveProductNameSchema>;

// /admin/to-review: settle a gold product's size. With a size, the gold
// product (and, with setMembers, every listing) gets it; without one the
// stored size is kept. A new name replaces the gold name either way.
export const resolveSizeReviewSchema = z.object({
  size: z
    .object({
      value: z.number().positive().max(10_000_000),
      unit: z.enum(['g', 'ml', 'count']),
      packageSize: z.number().int().min(1).max(1000),
    })
    .optional(),
  setMembers: z.boolean().default(true),
  canonicalName: z.string().trim().min(1).max(400).optional(),
  canonicalNameEn: z.string().trim().min(1).max(400).optional(),
});
export type TResolveSizeReviewInput = z.input<typeof resolveSizeReviewSchema>;

// /admin/to-review listings: approve a flagged listing (it shows in the app
// from now on) or split it into its own gold product, which never merges
// back with the one it left.
export const resolveListingCheckSchema = z.object({
  action: z.enum(['approve', 'split']),
});
export type TResolveListingCheckInput = z.infer<typeof resolveListingCheckSchema>;

// To review > Images: accept one suggested image (it becomes a product
// image; `primary` puts it first) or reject it
export const decideImageSuggestionSchema = z.object({
  accept: z.boolean(),
  primary: z.boolean().default(false),
});
export type TDecideImageSuggestionInput = z.input<typeof decideImageSuggestionSchema>;

// To review > Photo checks: keep the photo where it is, remove it, or move it
// to the product the listing that left belongs to now
export const decideImageCheckSchema = z.object({
  action: z.enum(['keep', 'remove', 'move']),
});
export type TDecideImageCheckInput = z.input<typeof decideImageCheckSchema>;

// To review > Brand images: accept a suggested logo/image (it replaces the
// brand's current one) or reject it
export const decideBrandImageSuggestionSchema = z.object({
  accept: z.boolean(),
});
export type TDecideBrandImageSuggestionInput = z.input<typeof decideBrandImageSuggestionSchema>;

// GET /admin/catalog/image-suggestions/missing — gold products with no image
// in the loose-goods departments (To review > No photo)
export const missingImageDepartments = ['meat', 'produce', 'fish'] as const;
export const missingImagesQuerySchema = z.object({
  department: z.enum(missingImageDepartments).optional(),
  /** unbranded only (counter meat, produce, fresh fish); "false" lists branded too */
  looseOnly: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});
export type TMissingImagesQuery = z.infer<typeof missingImagesQuerySchema>;
export type TMissingImagesQueryInput = z.input<typeof missingImagesQuerySchema>;
export type TMissingImageDepartment = (typeof missingImageDepartments)[number];

// GET /admin/to-review/{listings,held-gold,names,english-names}: a queue
// page narrowed by a search (any name, either script), a chain (slug) and,
// on Listings and Held gold, one blocker (release_gold.py's reason)
export const reviewQueueQuerySchema = z.object({
  search: z.string().max(200).optional(),
  chain: z
    .string()
    .regex(/^[a-z0-9_-]{1,40}$/)
    .optional(),
  blocker: z
    .string()
    .regex(/^[a-z_]{1,40}$/)
    .optional(),
  /** To review > Audit: the lowest finding score shown (default: the API's AUDIT_MIN_SCORE) */
  minScore: z.coerce.number().min(0).max(100).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});
export type TReviewQueueQuery = z.infer<typeof reviewQueueQuerySchema>;
export type TReviewQueueQueryInput = z.input<typeof reviewQueueQuerySchema>;

/** POST /admin/to-review/tax-numbers */
export const resolveTaxNumberSchema = z.object({
  taxNumber: z.string().regex(/^\d{13}$/),
  chainId: z.string().uuid(),
  decision: z.enum(['approve', 'reject']),
});
export type TResolveTaxNumberInput = z.infer<typeof resolveTaxNumberSchema>;
