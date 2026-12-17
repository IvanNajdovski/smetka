import { z } from 'zod';

// a seasonal collection's slug in a URL (GET /landing/collections/:slug,
// the admin's routes); an unknown one is a 404 in the service
export const collectionSlugParamSchema = z.string().regex(/^[a-z0-9-]{1,40}$/);

// GET /admin/collections/:slug/products: one collection's products, paged in SQL
export const adminCollectionProductsQuerySchema = z.object({
  /** in (default), added, removed, or all (any released product, to add one) */
  view: z.enum(['in', 'added', 'removed', 'all']).default('in'),
  search: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});
export type TAdminCollectionProductsQuery = z.infer<typeof adminCollectionProductsQuerySchema>;

// POST /admin/collections/:slug/products/:goldProductId: add it (true) or take it out (false)
export const adminCollectionOverrideSchema = z.object({
  included: z.boolean(),
});
export type TAdminCollectionOverride = z.infer<typeof adminCollectionOverrideSchema>;
