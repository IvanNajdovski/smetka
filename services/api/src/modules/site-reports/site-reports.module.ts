import { Module } from '@nestjs/common';

import { DatabaseModule } from '../database/database.module.js';
import { SiteReportsAdminController } from './site-reports-admin.controller.js';
import { SiteReportsController } from './site-reports.controller.js';
import { SiteReportsService } from './site-reports.service.js';

/** the public site's report routes only: what dist/public loads */
@Module({
  imports: [DatabaseModule],
  controllers: [SiteReportsController],
  providers: [SiteReportsService],
})
export class SiteReportsModule {}

/** the public routes plus the admin's Reports page: what dist/main loads */
@Module({
  imports: [DatabaseModule],
  controllers: [SiteReportsController, SiteReportsAdminController],
  providers: [SiteReportsService],
})
export class SiteReportsWithAdminModule {}
