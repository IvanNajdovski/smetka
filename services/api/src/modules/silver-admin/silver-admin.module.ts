import { Module } from '@nestjs/common';

import { DatabaseModule } from '../database/database.module.js';
import { SilverAdminController } from './silver-admin.controller.js';
import { SilverAdminService } from './silver-admin.service.js';

@Module({
  imports: [DatabaseModule],
  controllers: [SilverAdminController],
  providers: [SilverAdminService],
})
export class SilverAdminModule {}
