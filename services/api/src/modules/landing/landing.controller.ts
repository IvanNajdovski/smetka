import { Controller, Get, Param, Query, UseInterceptors } from '@nestjs/common';

import { landingProductRowsQuerySchema, landingBrandDirectoryQuerySchema, landingBrandsQuerySchema, landingChainSlugParamSchema, landingDealsQuerySchema, landingCompanyDealsQuerySchema,
  landingCompanyDirectoryQuerySchema, landingIdParamSchema, landingProductsQuerySchema, landingSimilarQuerySchema, collectionSlugParamSchema, productPriceChecksQuerySchema } from '@smetka/validation';
import type { TLandingProductRowsQuery, TLandingBrandDirectoryQuery, TLandingBrandsQuery, TLandingDealsQuery, TLandingCompanyDealsQuery,
  TLandingCompanyDirectoryQuery, TLandingProductsQuery, TProductPriceChecksQuery, TLandingSimilarQuery } from '@smetka/validation';

import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';

import { LogoToneInterceptor } from '../../common/logo-tone/logo-tone.interceptor.js';
import { CollectionsService } from './collections.service.js';
import { LandingService } from './landing.service.js';

/** public: the web home page's hero, deals and product comparison (no auth) */
// marks logos drawn for a dark plate (logoOnDark) in every response
@UseInterceptors(LogoToneInterceptor)
@Controller('landing')
export class LandingController {
  constructor(
    private readonly landingService: LandingService,
    private readonly collectionsService: CollectionsService,
  ) {}

  /** the seasonal collections: in season first, each with today's count,
   *  lowest price and a few photos (the home strip, the header, /collections) */
  @Get('collections')
  async collections() {
    return this.collectionsService.list();
  }

  /** one collection's page header and department chips; its products are
   *  GET products?collection=<slug> */
  @Get('collections/:slug')
  async collection(@Param('slug', new ZodValidationPipe(collectionSlugParamSchema)) slug: string) {
    return this.collectionsService.page(slug);
  }

  @Get('hero')
  async hero() {
    return this.landingService.hero();
  }

  /** the hero's chains, flyers and all-brands ribbon, before the slower highlights */
  @Get('hero/chains')
  async heroChains() {
    return this.landingService.heroChains();
  }

  @Get('deals')
  async deals() {
    return this.landingService.deals();
  }

  @Get('deals/page')
  async dealsPage(@Query(new ZodValidationPipe(landingDealsQuerySchema)) query: TLandingDealsQuery) {
    return this.landingService.dealsPage(query);
  }

  @Get('products')
  async products(@Query(new ZodValidationPipe(landingProductsQuerySchema)) query: TLandingProductsQuery) {
    return this.landingService.cachedProducts(query);
  }

  /** the /products page's rows: every department, or one's subcategories
   *  (declared before products/:id, which would take "rows" for an id) */
  @Get('products/rows')
  async productRows(@Query(new ZodValidationPipe(landingProductRowsQuerySchema)) query: TLandingProductRowsQuery) {
    return this.landingService.productRows(query);
  }

  /** "Is this a good price?" for the cards on screen
   *  (declared before products/:id, which would take "price-checks" for an id) */
  @Get('products/price-checks')
  async productPriceChecks(@Query(new ZodValidationPipe(productPriceChecksQuerySchema)) query: TProductPriceChecksQuery) {
    return this.landingService.productPriceChecks(query.ids);
  }

  /** the product page's store availability: every store listing it today */
  @Get('products/:id/stores')
  async productStores(@Param('id', new ZodValidationPipe(landingIdParamSchema)) id: string) {
    return this.landingService.productStores(id);
  }

  /** the product page's "Is this a good price?" */
  @Get('products/:id/price-check')
  async productPriceCheck(@Param('id', new ZodValidationPipe(landingIdParamSchema)) id: string) {
    return this.landingService.productPriceCheck(id);
  }

  /** the product page's price graph: each chain's price over time */
  @Get('products/:id/price-history')
  async productPriceHistory(@Param('id', new ZodValidationPipe(landingIdParamSchema)) id: string) {
    return this.landingService.productPriceHistory(id);
  }

  /** the product page's "Similar by" chips: each option's count */
  @Get('products/:id/similar/options')
  async similarOptions(@Param('id', new ZodValidationPipe(landingIdParamSchema)) id: string) {
    return this.landingService.similarOptions(id);
  }

  /** the product page's "Similar by" row: one option, one page */
  @Get('products/:id/similar')
  async similarProducts(
    @Param('id', new ZodValidationPipe(landingIdParamSchema)) id: string,
    @Query(new ZodValidationPipe(landingSimilarQuerySchema)) query: TLandingSimilarQuery,
  ) {
    return this.landingService.similarProducts(id, query);
  }

  /** a merged-away product's new page (404 when there is none) */
  @Get('products/:id/redirect')
  async productRedirect(@Param('id', new ZodValidationPipe(landingIdParamSchema)) id: string) {
    return this.landingService.productRedirect(id);
  }

  @Get('products/:id')
  async product(@Param('id', new ZodValidationPipe(landingIdParamSchema)) id: string) {
    return this.landingService.productPage(id);
  }

  @Get('sitemap')
  async sitemap() {
    return this.landingService.sitemap();
  }

  /** the /chains page: every chain with its stores */
  @Get('chains')
  async chains() {
    return this.landingService.chainDirectory();
  }

  @Get('chains/:slug')
  async chain(@Param('slug', new ZodValidationPipe(landingChainSlugParamSchema)) slug: string) {
    return this.landingService.chainPage(slug);
  }

  /** the home brand section: a few brands at a time, optionally one department's */
  @Get('brands')
  async brands(@Query(new ZodValidationPipe(landingBrandsQuerySchema)) query: TLandingBrandsQuery) {
    return this.landingService.brandsPage(query);
  }

  /** the /brands page: every brand, a page at a time, optionally a name search
   *  (declared before brands/:id, which would take "directory" for an id) */
  @Get('brands/directory')
  async brandDirectory(@Query(new ZodValidationPipe(landingBrandDirectoryQuerySchema)) query: TLandingBrandDirectoryQuery) {
    return this.landingService.brandDirectory(query);
  }

  /** the /brands page's "By category": every department as a row of brands
   *  (declared before brands/:id, which would take "rows" for an id) */
  @Get('brands/rows')
  async brandRows() {
    return this.landingService.brandRows();
  }

  @Get('brands/:id')
  async brand(@Param('id', new ZodValidationPipe(landingIdParamSchema)) id: string) {
    return this.landingService.brandPage(id);
  }

  /** the /companies page: every company with a page, a page at a time,
   *  optionally a name search (declared before companies/:id) */
  @Get('companies')
  async companies(@Query(new ZodValidationPipe(landingCompanyDirectoryQuerySchema)) query: TLandingCompanyDirectoryQuery) {
    return this.landingService.companyDirectory(query);
  }

  /** the company page: a maker's or distributor's header and brands */
  @Get('companies/:id')
  async company(@Param('id', new ZodValidationPipe(landingIdParamSchema)) id: string) {
    return this.landingService.companyPage(id);
  }

  /** the company page's deals, a page at a time */
  @Get('companies/:id/deals')
  async companyDeals(
    @Param('id', new ZodValidationPipe(landingIdParamSchema)) id: string,
    @Query(new ZodValidationPipe(landingCompanyDealsQuerySchema)) query: TLandingCompanyDealsQuery,
  ) {
    return this.landingService.companyDeals(id, query);
  }
}
