import { Module } from '@nestjs/common';

import { DatabaseModule } from '../database/database.module.js';
import { ChainsAdminController } from './chains-admin.controller.js';
import { ChainsAdminService } from './chains-admin.service.js';

@Module({
  imports: [DatabaseModule],
  controllers: [ChainsAdminController],
  providers: [ChainsAdminService],
})
export class ChainsAdminModule {}
