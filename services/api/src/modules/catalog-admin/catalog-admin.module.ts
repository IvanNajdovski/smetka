import { Module } from '@nestjs/common';

import { DatabaseModule } from '../database/database.module.js';
import { CatalogAdminController } from './catalog-admin.controller.js';
import { CatalogAdminService } from './catalog-admin.service.js';

@Module({
  imports: [DatabaseModule],
  controllers: [CatalogAdminController],
  providers: [CatalogAdminService],
  exports: [CatalogAdminService],
})
export class CatalogAdminModule {}
