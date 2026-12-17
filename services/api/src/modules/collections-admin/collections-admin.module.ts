import { Module } from '@nestjs/common';

import { LandingModule } from '../landing/landing.module.js';
import { CollectionsAdminController } from './collections-admin.controller.js';
import { CollectionsAdminService } from './collections-admin.service.js';

// Admin > Collections (local API only, not in PublicModule)
@Module({
  imports: [LandingModule],
  controllers: [CollectionsAdminController],
  providers: [CollectionsAdminService],
})
export class CollectionsAdminModule {}
