import { z } from 'zod';

// manual admin edit (catalog-admin's new Chains page) — same partial-update
// shape as updateBrandSchema: every field optional/independently-settable,
// so toggling `enabled` doesn't require re-sending websiteUrl.
export const updateChainSchema = z.object({
  websiteUrl: z.string().url().max(512).nullable().optional(),
  enabled: z.boolean().optional(),
  /** the home hero's paid place 1-3, null to drop it (one chain per place) */
  heroPosition: z.number().int().min(1).max(3).nullable().optional(),
  /** the chain's own colour, #rrggbb */
  brandColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .transform((v) => v.toLowerCase())
    .nullable()
    .optional(),
});
export type TUpdateChainInput = z.infer<typeof updateChainSchema>;
