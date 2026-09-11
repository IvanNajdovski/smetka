import { Controller, Delete, Get, Param, Post, Query, UseGuards } from '@nestjs/common';

import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import type { IAuthenticatedUser } from '../../common/guards/jwt-auth.guard.js';
import { WatchlistService } from './watchlist.service.js';

@Controller('watchlist')
@UseGuards(JwtAuthGuard)
export class WatchlistController {
  constructor(private readonly watchlistService: WatchlistService) {}

  @Get()
  async list(@CurrentUser() user: IAuthenticatedUser) {
    return this.watchlistService.list(user.sub);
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
