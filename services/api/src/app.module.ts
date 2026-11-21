import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { AuthModule } from './modules/auth/auth.module.js';
import { CatalogAdminModule } from './modules/catalog-admin/catalog-admin.module.js';
import { CategoryReviewModule } from './modules/category-review/category-review.module.js';
import { QualityReviewModule } from './modules/quality-review/quality-review.module.js';
import { ChainsAdminModule } from './modules/chains-admin/chains-admin.module.js';
import { PipelineRunsAdminModule } from './modules/pipeline-runs-admin/pipeline-runs-admin.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { IngestSchedulerModule } from './modules/ingest-scheduler/ingest-scheduler.module.js';
import { MergeReviewModule } from './modules/merge-review/merge-review.module.js';
import { ReviewQueueModule } from './modules/review-queue/review-queue.module.js';
import { ReceiptsModule } from './modules/receipts/receipts.module.js';
import { WatchlistModule } from './modules/watchlist/watchlist.module.js';
import { LandingModule } from './modules/landing/landing.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    HealthModule,
    AuthModule,
    IngestSchedulerModule,
    ReceiptsModule,
    WatchlistModule,
    LandingModule,
    MergeReviewModule,
    CatalogAdminModule,
    CategoryReviewModule,
    QualityReviewModule,
    ReviewQueueModule,
    ChainsAdminModule,
    PipelineRunsAdminModule,
  ],
})
export class AppModule {}
