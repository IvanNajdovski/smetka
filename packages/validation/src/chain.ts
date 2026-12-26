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

const hhmm = z.string().regex(/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/, 'HH:MM');

/** To review > Store hours: a person's week for one store (source 'manual').
 *  A day left out is unknown; a day with no periods is closed; two periods
 *  = a lunch break. Replaces the store's earlier manual hours. */
export const setStoreHoursSchema = z.object({
  days: z
    .array(
      z.object({
        weekday: z.number().int().min(1).max(7),
        periods: z
          .array(z.object({ opens: hhmm, closes: hhmm }).refine((p) => p.opens < p.closes, 'closes before it opens'))
          .max(2),
      }),
    )
    .max(7)
    .refine((days) => new Set(days.map((d) => d.weekday)).size === days.length, 'a weekday twice'),
});
export type TSetStoreHoursInput = z.infer<typeof setStoreHoursSchema>;


/** the admin's chain page: a person sets a store open or closed */
export const updateStoreStatusSchema = z.object({
  businessStatus: z.enum(['OPERATIONAL', 'CLOSED_TEMPORARILY', 'CLOSED_PERMANENTLY']),
});
export type TUpdateStoreStatusInput = z.infer<typeof updateStoreStatusSchema>;

/** the admin's chain page: whether a store is in a mall */
export const updateStoreMallSchema = z.object({ inMall: z.boolean() });
export type TUpdateStoreMallInput = z.infer<typeof updateStoreMallSchema>;

/** the admin's chain page: a person moves a store's pin (and may fix its
 *  street); stored as geocode_source 'manual', which no script overwrites */
export const updateStoreLocationSchema = z.object({
  // North Macedonia with a margin
  lat: z.number().min(40.5).max(42.6),
  lng: z.number().min(20.2).max(23.3),
  address: z.string().trim().min(1).max(240).optional(),
});
export type TUpdateStoreLocationInput = z.infer<typeof updateStoreLocationSchema>;
