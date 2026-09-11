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
  websiteUrl: z.string().url().max(512).nullable().optional(),
  checkRelatedProducts: z.boolean().optional(),
  description: z.string().max(2000).nullable().optional(),
});
export type TUpdateBrandInput = z.infer<typeof updateBrandSchema>;

// same admin-picked-subset shape as mergeProductsSchema above, applied to
// brands instead — real need found live 2026-09-05: a scan of brand_aliases
// turned up dozens of pre-existing duplicate brand entities (case/script
// variants and outright misspellings, e.g. "Дове"/"ДОВЕ" pointing at two
// different brand rows), so the admin Brands page needs the same manual
// merge escape hatch products already have.
export const mergeBrandsSchema = z.object({
  keeperBrandId: z.string().uuid(),
  memberBrandIds: z.array(z.string().uuid()).min(2),
});
export type TMergeBrandsInput = z.infer<typeof mergeBrandsSchema>;
