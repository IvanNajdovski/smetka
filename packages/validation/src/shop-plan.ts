import { z } from 'zod';

import { lineQtySchema } from './shopping-list';

// POST /shop/plan: the visitor's location (rounded on the device) or a
// town, and the shopping list's products with how many of each
export const shopPlanSchema = z
  .object({
    lat: z.number().min(40).max(43).optional(),
    lng: z.number().min(20).max(23.5).optional(),
    town: z.string().trim().min(1).max(60).optional(),
    // with a location: only stores with an exact pin this close (km);
    // left out, the search widens on its own up to 30 km
    maxKm: z.union([z.literal(1), z.literal(3), z.literal(5), z.literal(10)]).optional(),
    // markets the shopper left out: no plan uses them
    excludeChainIds: z.array(z.string().uuid()).max(50).optional(),
    // plan with the stores closed today too (planning for another day)
    includeClosed: z.boolean().optional(),
    items: z
      .array(z.object({ id: z.string().uuid(), qty: lineQtySchema }))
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

// IShopPrefs: replaced whole on save
export const shopPrefsSchema = z
  .object({
    place: z
      .union([
        z.object({ lat: point.shape.lat, lng: point.shape.lng, label: z.string().trim().max(80).optional() }).strict(),
        z.object({ town: z.string().trim().min(1).max(60) }).strict(),
      ])
      .optional(),
    maxKm: z.union([z.literal(1), z.literal(3), z.literal(5), z.literal(10)]).optional(),
    excludedChainIds: z.array(z.string().uuid()).max(50).optional(),
    preference: z.enum(['balanced', 'cheapest', 'closest']).optional(),
  })
  .strict();
export type TShopPrefsInput = z.infer<typeof shopPrefsSchema>;

export const userSettingsPatchSchema = z.object({
  town: z.string().trim().min(1).max(60).nullable().optional(),
  favoriteChainIds: z.array(z.string().uuid()).max(500).optional(),
  shop: shopPrefsSchema.optional(),
}).strict().refine((input) => input.town !== undefined || input.favoriteChainIds !== undefined || input.shop !== undefined);

export type TUserSettingsPatch = z.infer<typeof userSettingsPatchSchema>;
