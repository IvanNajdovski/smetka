import { Module } from '@nestjs/common';

import { LandingController } from './landing.controller.js';
import { CollectionsService } from './collections.service.js';
import { LandingService } from './landing.service.js';

@Module({
  controllers: [LandingController],
  providers: [LandingService, CollectionsService],
  exports: [LandingService, CollectionsService],
})
export class LandingModule {}
