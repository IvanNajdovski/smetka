import { z } from 'zod';

// POST /watchlist/shop-plan: the user's location (rounded on the device) or
// a town, and optionally the followed products to include (default: all)
export const shopPlanSchema = z
  .object({
    lat: z.number().min(40).max(43).optional(),
    lng: z.number().min(20).max(23.5).optional(),
    town: z.string().trim().min(1).max(60).optional(),
    productIds: z.array(z.string().uuid()).max(300).optional(),
  })
  .refine((v) => (v.lat !== undefined && v.lng !== undefined) || Boolean(v.town), {
    message: 'Send a location or a town',
  });
export type TShopPlanInput = z.infer<typeof shopPlanSchema>;

const point = z.object({ lat: z.number().min(40).max(43), lng: z.number().min(20).max(23.5) });

/** POST /watchlist/shop-route: the user's start (rounded, optional) and the plan's pinned stops */
export const shopRouteSchema = z.object({
  start: point.optional(),
  stops: z.array(point).min(1).max(3),
});

export type TShopRouteInput = z.infer<typeof shopRouteSchema>;
