import { z } from 'zod';

/** products one public listing pages through at most; every subcategory is
 *  smaller (the largest had 555, 2026-12), so a longer list is narrowed by
 *  category or search instead */
export const LISTING_MAX_PRODUCTS = 600;

const withinListing = (query: { page: number; pageSize: number }) => query.page * query.pageSize < LISTING_MAX_PRODUCTS;
const LISTING_ERROR = { message: `a listing ends after ${LISTING_MAX_PRODUCTS} products`, path: ['page'] };

/** the page after `last`, or undefined at the end of the listing or its cap */
export const nextListingPage = (last: { page: number; pageSize: number; total: number }): number | undefined =>
  (last.page + 1) * last.pageSize < Math.min(last.total, LISTING_MAX_PRODUCTS) ? last.page + 1 : undefined;

// GET /landing/products — every comparable product, paged; optionally one
// department and/or the products one chain sells (by slug), and a search
// GET /watchlist/products takes it as it is: the user's own list has no cap
export const watchlistProductsQuerySchema = z.object({
  departmentId: z.string().uuid().optional(),
  chain: z
    .string()
    .regex(/^[a-z0-9_-]{1,64}$/)
    .optional(),
  /** one brand's products (the brand page) */
  brandId: z.string().uuid().optional(),
  /** the brands a company makes or distributes in MK (the company page) */
  companyId: z.string().uuid().optional(),
  /** one subcategory (the brand page's category chips) */
  categoryId: z.string().uuid().optional(),
  /** sorts this department's products first without filtering (the home
   *  brand section's chip on a brand's row) */
  preferDepartmentId: z.string().uuid().optional(),
  /** words to find in the product's Macedonian or English name (either script) */
  q: z.string().trim().max(100).optional(),
  /** only these products, comma separated (the shopping list's lines; up to 300) */
  ids: z
    .string()
    .regex(/^[0-9a-f-]{36}(,[0-9a-f-]{36}){0,299}$/i)
    .optional(),
  /** by the lowest price: cheapest (`price`) or most expensive (`price_desc`)
   *  first; without it, the default ranking (deals, chain count) */
  sort: z.enum(['price', 'price_desc']).optional(),
  /** only new products, newest first: first listed in the last 30 days at
   *  `chain`, or (without it) at any chain, i.e. new to the market */
  fresh: z
    .union([z.boolean(), z.enum(['true', 'false']).transform((v) => v === 'true')])
    .optional(),
  /** one seasonal collection's products (its slug) */
  collection: z
    .string()
    .regex(/^[a-z0-9-]{1,40}$/)
    .optional(),
  page: z.coerce.number().int().min(0).max(1000).default(0),
  pageSize: z.coerce.number().int().min(1).max(60).default(24),
});
export const landingProductsQuerySchema = watchlistProductsQuerySchema.refine(withinListing, LISTING_ERROR);
export type TLandingProductsQuery = z.infer<typeof landingProductsQuerySchema>;

// GET /landing/deals/page — one page of today's deals, optionally one
// department ("All" without it) and a name search
export const landingDealsQuerySchema = z.object({
  departmentId: z.string().uuid().optional(),
  /** words to find in the deal's Macedonian or English name (either script) */
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(0).max(1000).default(0),
  pageSize: z.coerce.number().int().min(1).max(60).default(24),
}).refine(withinListing, LISTING_ERROR);
export type TLandingDealsQuery = z.infer<typeof landingDealsQuerySchema>;

// GET /landing/companies — the companies directory, a page at a time,
// optionally a name search (each word in one of its names)
export const landingCompanyDirectoryQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  /** companies with a product in this department */
  departmentId: z.string().uuid().optional(),
  /** companies from this country (manufacturers.country, English) */
  country: z.string().trim().min(1).max(80).optional(),
  page: z.coerce.number().int().min(0).max(500).default(0),
  pageSize: z.coerce.number().int().min(1).max(60).default(30),
});
export type TLandingCompanyDirectoryQuery = z.infer<typeof landingCompanyDirectoryQuerySchema>;

// GET /landing/companies/:id/deals — one page of the company's deals today
export const landingCompanyDealsQuerySchema = z.object({
  page: z.coerce.number().int().min(0).max(1000).default(0),
  pageSize: z.coerce.number().int().min(1).max(60).default(24),
}).refine(withinListing, LISTING_ERROR);
export type TLandingCompanyDealsQuery = z.infer<typeof landingCompanyDealsQuerySchema>;

// GET /landing/brands/:id and /landing/products/:id
// GET /landing/brands — the home brand section, a few brands at a time,
// optionally one department's, optionally a name search
export const landingBrandsQuerySchema = z.object({
  departmentId: z.string().uuid().optional(),
  /** only brands with a released product this chain sells (the chain page) */
  chain: z
    .string()
    .regex(/^[a-z0-9_-]{1,64}$/)
    .optional(),
  /** with `chain`: only that chain's own labels (the "Only at" chip) */
  ownOnly: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  /** words to find in the brand's names or aliases (either script) */
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(0).max(100).default(0),
  pageSize: z.coerce.number().int().min(1).max(12).default(2),
});
export type TLandingBrandsQuery = z.infer<typeof landingBrandsQuerySchema>;

// GET /landing/products/rows — the /products page's rows: every
// department, or one department's subcategories
export const landingProductRowsQuerySchema = z.object({
  departmentId: z.string().uuid().optional(),
  /** one brand's products, a row per department (the brand page's "By category") */
  brandId: z.string().uuid().optional(),
  /** only products matching this search (as on /landing/products); rows without a match are left out */
  q: z.string().trim().max(100).optional(),
});
export type TLandingProductRowsQuery = z.infer<typeof landingProductRowsQuerySchema>;

// GET /landing/brands/directory — the /brands page: every brand with a
// released product, a page at a time, optionally a name search
export const landingBrandDirectoryQuerySchema = z.object({
  /** only brands with a released product in this department (its card shows those products) */
  departmentId: z.string().uuid().optional(),
  /** words to find in the brand's names, aliases or translations (either script) */
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(0).max(500).default(0),
  pageSize: z.coerce.number().int().min(1).max(40).default(20),
});
export type TLandingBrandDirectoryQuery = z.infer<typeof landingBrandDirectoryQuerySchema>;

export const landingIdParamSchema = z.string().uuid();

/** products a GET /landing/products/price-checks answers for at most */
export const PRICE_CHECKS_MAX_IDS = 60;
// GET /landing/products/price-checks — comma separated ids
export const productPriceChecksQuerySchema = z.object({
  ids: z
    .string()
    .max(PRICE_CHECKS_MAX_IDS * 37)
    .transform((v) => v.toLowerCase().split(','))
    .pipe(z.array(z.string().uuid()).min(1).max(PRICE_CHECKS_MAX_IDS)),
});
export type TProductPriceChecksQuery = z.infer<typeof productPriceChecksQuerySchema>;

// GET /landing/products/:id/similar — the product page's "Similar by" row:
// the other products in its subcategory, narrowed by one option (keep in
// step with shared-types' TSimilarBy)
export const SIMILAR_BY = ['all', 'cheaper', 'promo', 'other_brands', 'healthier', 'less_processed', 'less_sugar'] as const;
export const landingSimilarQuerySchema = z.object({
  by: z.enum(SIMILAR_BY).default('all'),
  page: z.coerce.number().int().min(0).max(1000).default(0),
  pageSize: z.coerce.number().int().min(1).max(60).default(24),
}).refine(withinListing, LISTING_ERROR);
export type TLandingSimilarQuery = z.infer<typeof landingSimilarQuerySchema>;

// GET /landing/chains/:slug
export const landingChainSlugParamSchema = z.string().regex(/^[a-z0-9_]{1,40}$/);
