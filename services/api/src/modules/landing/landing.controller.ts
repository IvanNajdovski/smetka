import { Controller, Get, Param, Query, UseInterceptors } from '@nestjs/common';

import { landingBrandsQuerySchema, landingChainSlugParamSchema, landingDealsQuerySchema, landingIdParamSchema, landingProductsQuerySchema } from '@smetka/validation';
import type { TLandingBrandsQuery, TLandingDealsQuery, TLandingProductsQuery } from '@smetka/validation';

import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';

import { LogoToneInterceptor } from '../../common/logo-tone/logo-tone.interceptor.js';
import { LandingService } from './landing.service.js';

/** public: the web home page's hero, deals and product comparison (no auth) */
// marks logos drawn for a dark plate (logoOnDark) in every response
@UseInterceptors(LogoToneInterceptor)
@Controller('landing')
export class LandingController {
  constructor(private readonly landingService: LandingService) {}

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

  @Get('products/:id')
  async product(@Param('id', new ZodValidationPipe(landingIdParamSchema)) id: string) {
    return this.landingService.productPage(id);
  }

  @Get('sitemap')
  async sitemap() {
    return this.landingService.sitemap();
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

  @Get('brands/:id')
  async brand(@Param('id', new ZodValidationPipe(landingIdParamSchema)) id: string) {
    return this.landingService.brandPage(id);
  }
}
