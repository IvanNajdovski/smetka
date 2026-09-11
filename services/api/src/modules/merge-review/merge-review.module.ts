import { Module } from '@nestjs/common';

import { CatalogAdminModule } from '../catalog-admin/catalog-admin.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { MergeReviewController } from './merge-review.controller.js';
import { MergeReviewService } from './merge-review.service.js';

@Module({
  imports: [DatabaseModule, CatalogAdminModule],
  controllers: [MergeReviewController],
  providers: [MergeReviewService],
})
export class MergeReviewModule {}
