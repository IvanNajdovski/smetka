import { z } from 'zod';

import { reviewQueueQuerySchema } from './review-queue';

/** GET /admin/audit-findings: `blocker` is the finding kind, `product` keeps
 *  the findings about one gold product */
export const auditFindingsQuerySchema = reviewQueueQuerySchema.extend({
  product: z.string().uuid().optional(),
  sort: z.enum(['score', 'newest']).default('score'),
});
export type TAuditFindingsQuery = z.infer<typeof auditFindingsQuerySchema>;
export type TAuditFindingsQueryInput = z.input<typeof auditFindingsQuerySchema>;

/** POST /admin/audit-findings/:id/resolve: "correct" (it's right as it is)
 *  or "fixed" (the listings were just split or merged) */
export const resolveAuditFindingSchema = z.object({
  status: z.enum(['correct', 'fixed']),
});
export type TResolveAuditFindingInput = z.infer<typeof resolveAuditFindingSchema>;
