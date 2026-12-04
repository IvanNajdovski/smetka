import { Module } from '@nestjs/common';

import { CatalogAdminModule } from '../catalog-admin/catalog-admin.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { GoldAuditController } from './gold-audit.controller.js';
import { GoldAuditService } from './gold-audit.service.js';

@Module({
  imports: [DatabaseModule, CatalogAdminModule],
  controllers: [GoldAuditController],
  providers: [GoldAuditService],
})
export class GoldAuditModule {}
