import { UserSettingsController } from './user-settings.controller.js';
import { SavingsController } from './savings.controller.js';
import { Module } from '@nestjs/common';

import { LandingModule } from '../landing/landing.module.js';

import { WatchlistController } from './watchlist.controller.js';
import { WatchlistService } from './watchlist.service.js';

@Module({
  imports: [LandingModule],
  controllers: [WatchlistController, SavingsController, UserSettingsController],
  providers: [WatchlistService],
})
export class WatchlistModule {}
