import { Module } from '@nestjs/common';

import { DatabaseModule } from '../database/database.module.js';
import { GoldAdminController } from './gold-admin.controller.js';
import { GoldAdminService } from './gold-admin.service.js';

@Module({
  imports: [DatabaseModule],
  controllers: [GoldAdminController],
  providers: [GoldAdminService],
})
export class GoldAdminModule {}
