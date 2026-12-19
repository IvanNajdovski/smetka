import { z } from 'zod';

// POST /shop/plan: the visitor's location (rounded on the device) or a
// town, and the shopping list's products with how many of each
export const shopPlanSchema = z
  .object({
    lat: z.number().min(40).max(43).optional(),
    lng: z.number().min(20).max(23.5).optional(),
    town: z.string().trim().min(1).max(60).optional(),
    // with a location: only stores with an exact pin this close (km);
    // left out, the search widens on its own up to 30 km
    maxKm: z.union([z.literal(1), z.literal(3), z.literal(5)]).optional(),
    items: z
      .array(z.object({ id: z.string().uuid(), qty: z.number().int().min(1).max(99) }))
      .min(1)
      .max(300),
  })
  .refine((v) => (v.lat !== undefined && v.lng !== undefined) || Boolean(v.town), {
    message: 'Send a location or a town',
  });
export type TShopPlanInput = z.infer<typeof shopPlanSchema>;

const point = z.object({ lat: z.number().min(40).max(43), lng: z.number().min(20).max(23.5) });

/** POST /shop/route: the user's start (rounded, optional) and the plan's pinned stops */
export const shopRouteSchema = z.object({
  start: point.optional(),
  stops: z.array(point).min(1).max(3),
});

export type TShopRouteInput = z.infer<typeof shopRouteSchema>;

export const userSettingsPatchSchema = z.object({
  town: z.string().trim().min(1).max(60).nullable().optional(),
  favoriteChainIds: z.array(z.string().uuid()).max(500).optional(),
}).strict().refine((input) => input.town !== undefined || input.favoriteChainIds !== undefined);

export type TUserSettingsPatch = z.infer<typeof userSettingsPatchSchema>;
