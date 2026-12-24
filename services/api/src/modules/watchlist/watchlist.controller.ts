import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards, UseInterceptors } from '@nestjs/common';

import { landingProductRowsQuerySchema, landingProductsQuerySchema, followProductSchema, watchlistNotifySchema } from '@smetka/validation';
import type { TLandingProductRowsQuery, TLandingProductsQuery, TFollowProduct, TWatchlistNotifyInput } from '@smetka/validation';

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

  /** followed products with notifications off (the bell) */
  @Get('quiet')
  async quiet(@CurrentUser() user: IAuthenticatedUser) {
    return this.watchlistService.quietIds(user.sub);
  }

  @Patch(':productId/notify')
  async notify(
    @CurrentUser() user: IAuthenticatedUser,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body(new ZodValidationPipe(watchlistNotifySchema)) body: TWatchlistNotifyInput,
  ) {
    return this.watchlistService.setNotify(user.sub, productId, body.notify);
  }

  /** "My products" by category: a row per department of the followed
   *  products, or with `departmentId` per subcategory */
  @Get('products/rows')
  async productRows(
    @CurrentUser() user: IAuthenticatedUser,
    @Query(new ZodValidationPipe(landingProductRowsQuerySchema)) query: TLandingProductRowsQuery,
  ) {
    return this.landingService.productRows({ departmentId: query.departmentId }, user.sub);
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
  async follow(
    @CurrentUser() user: IAuthenticatedUser,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body(new ZodValidationPipe(followProductSchema.nullish())) input?: TFollowProduct,
  ) {
    return this.watchlistService.follow(user.sub, productId, input?.notify, input?.quiet);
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
