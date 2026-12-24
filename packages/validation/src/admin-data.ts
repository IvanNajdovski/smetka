import { z } from 'zod';

/** the shared query of every admin data list: search across every name,
 *  quick filters as a comma list, offset paging */
export const adminListQuerySchema = z.object({
  search: z.string().max(200).optional(),
  filter: z.string().max(400).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});
export type TAdminListQuery = z.infer<typeof adminListQuerySchema>;

export const adminSilverListQuerySchema = adminListQuerySchema.extend({
  chainId: z.string().uuid().optional(),
});
export type TAdminSilverListQuery = z.infer<typeof adminSilverListQuerySchema>;

/** GET /admin/gold: most widely sold first, or the newest warning first */
export const adminGoldListQuerySchema = adminListQuerySchema.extend({
  sort: z.enum(['chains', 'warning']).default('chains'),
});
export type TAdminGoldListQuery = z.infer<typeof adminGoldListQuerySchema>;

const name = z.string().trim().min(1).max(300);
const optionalText = (max: number) => z.string().trim().max(max).nullable().optional();
const sizeFields = {
  sizeValue: z.number().positive().max(1_000_000).nullable().optional(),
  sizeUnit: z.enum(['g', 'kg', 'ml', 'count']).nullable().optional(),
  unitType: z.enum(['weight', 'volume', 'count']).nullable().optional(),
  packageSize: z.number().int().min(1).max(1000).nullable().optional(),
};
const saleType = z.enum(['raw_bulk', 'prepared', 'packaged', 'undetermined']).optional();

/** a person's edit of a silver row: every field optional (only the changed
 *  ones are sent); `brandId: null` means "no brand" (unbranded) */
export const updateAdminSilverSchema = z
  .object({
    canonicalName: name.optional(),
    canonicalNameEn: optionalText(300),
    brandId: z.string().uuid().nullable().optional(),
    categoryId: z.string().uuid().optional(),
    variant: optionalText(200),
    packaging: optionalText(60),
    ...sizeFields,
    saleType,
    barcode: z.string().trim().regex(/^\d{6,14}$/, 'A barcode is 6-14 digits').nullable().optional(),
    chainSku: optionalText(64),
  })
  .strict();
export type TUpdateAdminSilverInput = z.infer<typeof updateAdminSilverSchema>;

/** a person's edit of a gold product */
export const updateAdminGoldSchema = z
  .object({
    canonicalName: name.optional(),
    canonicalNameEn: optionalText(300),
    brandId: z.string().uuid().nullable().optional(),
    categoryId: z.string().uuid().optional(),
    variant: optionalText(200),
    ...sizeFields,
    saleType,
  })
  .strict();
export type TUpdateAdminGoldInput = z.infer<typeof updateAdminGoldSchema>;

/** link a listing into a gold product (a person's link) */
export const linkGoldListingSchema = z.object({
  silverProductId: z.string().uuid(),
});
export type TLinkGoldListingInput = z.infer<typeof linkGoldListingSchema>;

/** Gold > Pack contents: add a line (label as printed), optionally linked */
export const createGoldPackItemSchema = z.object({
  label: z.string().trim().min(1).max(200),
  quantity: z.number().int().min(1).max(99).default(1),
  itemGoldProductId: z.string().uuid().nullable().optional(),
  sourceUrl: z.string().url().max(1024).nullable().optional(),
});
export type TCreateGoldPackItemInput = z.infer<typeof createGoldPackItemSchema>;

/** Gold > Pack contents: change a line; itemGoldProductId null unlinks it */
export const updateGoldPackItemSchema = z
  .object({
    label: z.string().trim().min(1).max(200).optional(),
    quantity: z.number().int().min(1).max(99).optional(),
    itemGoldProductId: z.string().uuid().nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to change');
export type TUpdateGoldPackItemInput = z.infer<typeof updateGoldPackItemSchema>;

/** Gold > Split: the listings that leave together for one new product */
export const splitGoldListingsSchema = z.object({
  silverProductIds: z.array(z.string().uuid()).min(1).max(200),
});
export type TSplitGoldListingsInput = z.infer<typeof splitGoldListingsSchema>;
