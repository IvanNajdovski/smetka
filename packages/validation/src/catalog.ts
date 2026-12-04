import { z } from 'zod';

import { approveMergeCandidateSchema } from './merge-candidate';

// identical shape to approveMergeCandidateSchema — an ad hoc merge (any
// admin-picked set of products) and a detector-queued candidate's approval
// take the same body; reuse rather than redefine.
export const mergeProductsSchema = approveMergeCandidateSchema;
export type TMergeProductsInput = z.infer<typeof mergeProductsSchema>;

// "add item" to a product: either move an existing alias (wherever it
// currently lives) onto this product, or attach a previously-unmatched raw
// string (creates a brand-new product_aliases row) — see
// services/api/src/modules/catalog-admin.
export const attachAliasSchema = z.union([
  z.object({ aliasId: z.string().uuid() }),
  z.object({ chainId: z.string().uuid(), rawString: z.string().min(1).max(400) }),
]);
export type TAttachAliasInput = z.infer<typeof attachAliasSchema>;

export const assignCategorySchema = z.object({
  categoryId: z.string().uuid(),
});
export type TAssignCategoryInput = z.infer<typeof assignCategorySchema>;

// manual admin edit (catalog-admin's Brands page) — canonicalName/
// canonicalNameEn edits aren't wired up yet (services/ingest owns those
// today), left out rather than half-built. Both fields are optional/
// independently-settable (a PATCH is a partial update, not a full
// replace) — added checkRelatedProducts 2026-09-05 alongside websiteUrl
// specifically so the "flag this brand" checkbox can toggle without also
// having to resend the website URL field.
export const updateBrandSchema = z.object({
  // the old names stay as aliases, so listings keep resolving to the brand
  canonicalName: z.string().trim().min(1).max(120).optional(),
  canonicalNameEn: z.string().trim().max(120).nullable().optional(),
  websiteUrl: z.string().url().max(512).nullable().optional(),
  checkRelatedProducts: z.boolean().optional(),
  description: z.string().max(2000).nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
  manufacturerId: z.string().uuid().nullable().optional(),
  privateLabelChainId: z.string().uuid().nullable().optional(),
});
export type TUpdateBrandInput = z.infer<typeof updateBrandSchema>;

// manual admin create (the resolution queue's "create new brand" action,
// see services/api/src/modules/catalog-admin) — deliberately minimal,
// unlike services/ingest's own brand creation which also writes an alias;
// the resolve-brand call right after this one is what attaches the alias.
export const createBrandSchema = z.object({
  canonicalName: z.string().min(1).max(120),
  websiteUrl: z.string().url().max(512).nullable().optional(),
});
export type TCreateBrandInput = z.infer<typeof createBrandSchema>;

// the resolution queue's per-row brand decision: either link to an
// existing brand (adds an alias for this row's brandRaw text, same
// dedupe_brands.py-style conflict handling as mergeBrands) or confirm the
// row genuinely has no brand — mirrors the two real outcomes
// classify_sale_type.py's own has_brand axis already distinguishes.
export const resolveBrandSchema = z.union([
  z.object({ brandId: z.string().uuid() }),
  z.object({ unbranded: z.literal(true) }),
]);
export type TResolveBrandInput = z.infer<typeof resolveBrandSchema>;

export const setSaleTypeSchema = z.object({
  saleType: z.enum(['raw_bulk', 'prepared', 'packaged']),
});
export type TSetSaleTypeInput = z.infer<typeof setSaleTypeSchema>;

// a gold product image added by URL on /admin (stored as given, not
// downloaded); `primary` puts it first, making it gold_products.image_url
// the page an image was taken from (http/https), kept as
// gold_product_images.source_url so it can be credited or replaced later
export const goldImageSourceUrlSchema = z
  .string()
  .trim()
  .url()
  .max(1024)
  .regex(/^https?:\/\//i, 'Must be an http(s) link');

export const addGoldImageSchema = z.object({
  url: z.string().url().max(512),
  sourceUrl: goldImageSourceUrlSchema.optional(),
  primary: z.boolean().default(false),
});
export type TAddGoldImageInput = z.input<typeof addGoldImageSchema>;

// every image id of the product, in the new display order; the first
// becomes the primary
export const orderGoldImagesSchema = z.object({
  imageIds: z.array(z.string().uuid()).min(1),
});
export type TOrderGoldImagesInput = z.infer<typeof orderGoldImagesSchema>;

// same admin-picked-subset shape as mergeProductsSchema above, applied to
// brands instead — real need found live 2026-09-05: a scan of brand_aliases
// turned up dozens of pre-existing duplicate brand entities (case/script
// variants and outright misspellings, e.g. "Дове"/"ДОВЕ" pointing at two
// different brand rows), so the admin Brands page needs the same manual
// merge escape hatch products already have.
// POST /admin/catalog/brands/:id/distributors: who distributes the brand in
// a country (shared-types' DISTRIBUTOR_COUNTRIES), with the evidence
export const BRAND_DISTRIBUTOR_COUNTRIES = ['MK', 'RS', 'HR', 'SI', 'BA', 'ME', 'XK', 'AL', 'BG', 'GR'] as const;
export const addBrandDistributorSchema = z.object({
  companyId: z.string().uuid(),
  country: z.enum(BRAND_DISTRIBUTOR_COUNTRIES).default('MK'),
  sourceUrl: z.string().url().max(512).nullable().optional(),
});
export type TAddBrandDistributorInput = z.infer<typeof addBrandDistributorSchema>;

export const mergeBrandsSchema = z.object({
  keeperBrandId: z.string().uuid(),
  memberBrandIds: z.array(z.string().uuid()).min(2),
});
export type TMergeBrandsInput = z.infer<typeof mergeBrandsSchema>;

// manufacturers (the company behind a brand, see IManufacturer) — manual
// admin create/edit only. Only name is required; the rest is filled in as
// it's known. PATCH is partial, same as updateBrandSchema.
const manufacturerFields = {
  nameEn: z.string().max(160).nullable().optional(),
  country: z.string().max(60).nullable().optional(),
  websiteUrl: z.string().url().max(512).nullable().optional(),
  gs1Prefix: z.string().regex(/^\d{3,12}$/, 'Digits only (3-12)').nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
  // shared-types' CompanyKindEnum values (this package doesn't depend on it);
  // null = not reviewed yet
  kind: z.enum(['manufacturer', 'brand_owner', 'distributor', 'both']).nullable().optional(),
};
export const createManufacturerSchema = z.object({
  name: z.string().trim().min(1).max(160),
  ...manufacturerFields,
});
export type TCreateManufacturerInput = z.infer<typeof createManufacturerSchema>;

export const updateManufacturerSchema = z.object({
  name: z.string().trim().min(1).max(160).optional(),
  ...manufacturerFields,
});
export type TUpdateManufacturerInput = z.infer<typeof updateManufacturerSchema>;

// stage an image for replacing (To review > Copyright), or clear it with
// null; a sourceUrl given with null records where a kept image came from
export const flagGoldImageSchema = z.object({
  replaceReason: z.string().trim().min(1).max(255).nullable(),
  sourceUrl: goldImageSourceUrlSchema.optional(),
});
export type TFlagGoldImageInput = z.input<typeof flagGoldImageSchema>;
