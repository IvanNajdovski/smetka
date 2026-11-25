import { Controller, Delete, Get, Param, ParseUUIDPipe, Post, Query, UseGuards, UseInterceptors } from '@nestjs/common';


import { landingProductsQuerySchema } from '@smetka/validation';
import type { TLandingProductsQuery } from '@smetka/validation';

import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import type { IAuthenticatedUser } from '../../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { LandingService } from '../landing/landing.service.js';
import { LogoToneInterceptor } from '../../common/logo-tone/logo-tone.interceptor.js';
import { WatchlistService } from './watchlist.service.js';

// marks logos drawn for a dark plate (logoOnDark) in every response
@UseInterceptors(LogoToneInterceptor)
@Controller('watchlist')
@UseGuards(JwtAuthGuard)
export class WatchlistController {
  constructor(
    private readonly watchlistService: WatchlistService,
    private readonly landingService: LandingService,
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
