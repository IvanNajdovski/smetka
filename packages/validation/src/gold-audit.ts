import { z } from 'zod';

/** POST /admin/audit-findings/:id/resolve: "correct" (it's right as it is)
 *  or "fixed" (the listings were just split or merged) */
export const resolveAuditFindingSchema = z.object({
  status: z.enum(['correct', 'fixed']),
});
export type TResolveAuditFindingInput = z.infer<typeof resolveAuditFindingSchema>;
