import { z } from 'zod';

import { adminListQuerySchema } from './admin-data';

const days = z.coerce.number().pipe(z.union([z.literal(1), z.literal(7), z.literal(30)])).default(1);

// GET /admin/traffic/visitors: the public API's visitors over the last `days`
export const trafficVisitorsQuerySchema = adminListQuerySchema.extend({
  days,
  sort: z.enum(['listing', 'requests', 'product', 'barcode', 'last_seen']).default('listing'),
});
export type TTrafficVisitorsQuery = z.infer<typeof trafficVisitorsQuerySchema>;

// GET /admin/traffic/routes
export const trafficRoutesQuerySchema = z.object({ days });
export type TTrafficRoutesQuery = z.infer<typeof trafficRoutesQuerySchema>;

// POST /admin/traffic/blocks: `days` null blocks until unblocked
export const createTrafficBlockSchema = z.object({
  visitor: z.string().trim().min(2).max(50),
  userAgent: z.string().max(120).nullable().optional(),
  days: z.number().int().min(1).max(365).nullable(),
  note: z.string().trim().max(300).nullable().optional(),
});
export type TCreateTrafficBlockInput = z.infer<typeof createTrafficBlockSchema>;
