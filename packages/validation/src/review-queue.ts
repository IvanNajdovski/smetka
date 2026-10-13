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
