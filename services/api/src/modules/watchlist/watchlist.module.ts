import { Module } from '@nestjs/common';

import { LandingModule } from '../landing/landing.module.js';

import { WatchlistController } from './watchlist.controller.js';
import { WatchlistService } from './watchlist.service.js';

@Module({
  imports: [LandingModule],
  controllers: [WatchlistController],
  providers: [WatchlistService],
})
export class WatchlistModule {}
