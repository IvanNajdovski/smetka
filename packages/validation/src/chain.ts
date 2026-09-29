import { z } from 'zod';

// manual admin edit (catalog-admin's new Chains page) — same partial-update
// shape as updateBrandSchema: every field optional/independently-settable,
// so toggling `enabled` doesn't require re-sending websiteUrl.
export const updateChainSchema = z.object({
  websiteUrl: z.string().url().max(512).nullable().optional(),
  enabled: z.boolean().optional(),
});
export type TUpdateChainInput = z.infer<typeof updateChainSchema>;
