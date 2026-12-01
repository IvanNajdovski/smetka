import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, UseGuards, UseInterceptors } from '@nestjs/common';


import { landingProductsQuerySchema, shopPlanSchema, shopRouteSchema } from '@smetka/validation';
import type { TLandingProductsQuery, TShopPlanInput, TShopRouteInput } from '@smetka/validation';

import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import type { IAuthenticatedUser } from '../../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { LandingService } from '../landing/landing.service.js';
import { LogoToneInterceptor } from '../../common/logo-tone/logo-tone.interceptor.js';
import { ShopRouteService } from './shop-route.service.js';
import { WatchlistService } from './watchlist.service.js';

// marks logos drawn for a dark plate (logoOnDark) in every response
@UseInterceptors(LogoToneInterceptor)
@Controller('watchlist')
@UseGuards(JwtAuthGuard)
export class WatchlistController {
  constructor(
    private readonly watchlistService: WatchlistService,
    private readonly landingService: LandingService,
    private readonly shopRouteService: ShopRouteService,
  ) {}

  @Get()
  async list(@CurrentUser() user: IAuthenticatedUser) {
    return this.watchlistService.list(user.sub);
  }

  /** just the ids, for marking hearts on product cards */
  @Get('ids')
  async ids(@CurrentUser() user: IAuthenticatedUser) {
    return this.watchlistService.ids(user.sub);
  }

  /** the web's "My products": followed products priced like the compare
   *  list (today's price at every chain), a page at a time, with search */
  @Get('products')
  async products(
    @CurrentUser() user: IAuthenticatedUser,
    @Query(new ZodValidationPipe(landingProductsQuerySchema)) query: TLandingProductsQuery,
  ) {
    return this.landingService.products(query, user.sub);
  }

  /** "Shop now": the followed products split over 1-3 stores near the
   *  user (or in a town). POST so the location stays out of URLs and logs;
   *  declared before POST :productId, which would take "shop-plan" */
  @Post('shop-plan')
  @HttpCode(200)
  async shopPlan(
    @CurrentUser() user: IAuthenticatedUser,
    @Body(new ZodValidationPipe(shopPlanSchema)) body: TShopPlanInput,
  ) {
    return this.watchlistService.shopPlan(user.sub, body);
  }

  /** a car route through a plan's stops in the quickest order, from our
   *  own OSRM; empty when it's off. Before POST :productId too */
  @Post('shop-route')
  @HttpCode(200)
  async shopRoute(@Body(new ZodValidationPipe(shopRouteSchema)) body: TShopRouteInput) {
    return this.shopRouteService.route(body);
  }

  /** Shop now's first step: the saved products with their departments */
  @Get('shop-list')
  async shopList(@CurrentUser() user: IAuthenticatedUser) {
    return this.watchlistService.shopList(user.sub);
  }

  @Get('shop-towns')
  async shopTowns() {
    return this.watchlistService.shopTowns();
  }

  /** follow a product from a card (no purchase needed) */
  @Post(':productId')
  async follow(@CurrentUser() user: IAuthenticatedUser, @Param('productId', ParseUUIDPipe) productId: string) {
    return this.watchlistService.follow(user.sub, productId);
  }

  @Delete(':productId')
  async remove(@CurrentUser() user: IAuthenticatedUser, @Param('productId') productId: string) {
    return this.watchlistService.remove(user.sub, productId);
  }

  @Post(':productId/restore')
  async restore(@CurrentUser() user: IAuthenticatedUser, @Param('productId') productId: string) {
    return this.watchlistService.restore(user.sub, productId);
  }

  @Get('cheapest-stores')
  async cheapestStores(
    @CurrentUser() user: IAuthenticatedUser,
    @Query('categoryId') categoryId?: string,
  ) {
    return this.watchlistService.cheapestStores(user.sub, categoryId);
  }

  @Get(':productId/similar')
  async similar(@CurrentUser() user: IAuthenticatedUser, @Param('productId') productId: string) {
    return this.watchlistService.similar(user.sub, productId);
  }
}
