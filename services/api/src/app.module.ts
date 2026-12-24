import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { LogoToneModule } from './common/logo-tone/logo-tone.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { CatalogAdminModule } from './modules/catalog-admin/catalog-admin.module.js';
import { CategoryReviewModule } from './modules/category-review/category-review.module.js';
import { QualityReviewModule } from './modules/quality-review/quality-review.module.js';
import { SiteReportsWithAdminModule } from './modules/site-reports/site-reports.module.js';
import { ChainsAdminModule } from './modules/chains-admin/chains-admin.module.js';
import { TrafficAdminModule } from './modules/traffic-admin/traffic-admin.module.js';
import { UsersAdminModule } from './modules/users-admin/users-admin.module.js';
import { CollectionsAdminModule } from './modules/collections-admin/collections-admin.module.js';
import { PipelineRunsAdminModule } from './modules/pipeline-runs-admin/pipeline-runs-admin.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { GoldAuditModule } from './modules/gold-audit/gold-audit.module.js';
import { MergeReviewModule } from './modules/merge-review/merge-review.module.js';
import { ReviewQueueModule } from './modules/review-queue/review-queue.module.js';
import { ReceiptsModule } from './modules/receipts/receipts.module.js';
import { WatchlistModule } from './modules/watchlist/watchlist.module.js';
import { ShopModule } from './modules/shop/shop.module.js';
import { ShoppingListsModule } from './modules/shopping-lists/shopping-lists.module.js';
import { PushModule } from './modules/push/push.module.js';
import { LandingModule } from './modules/landing/landing.module.js';
import { SilverAdminModule } from './modules/silver-admin/silver-admin.module.js';
import { GoldAdminModule } from './modules/gold-admin/gold-admin.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    LogoToneModule,
    HealthModule,
    AuthModule,
    ReceiptsModule,
    WatchlistModule,
    ShopModule,
    ShoppingListsModule,
    PushModule,
    LandingModule,
    MergeReviewModule,
    GoldAuditModule,
    CatalogAdminModule,
    SilverAdminModule,
    GoldAdminModule,
    CategoryReviewModule,
    QualityReviewModule,
    SiteReportsWithAdminModule,
    ReviewQueueModule,
    ChainsAdminModule,
    UsersAdminModule,
    TrafficAdminModule,
    CollectionsAdminModule,
    PipelineRunsAdminModule,
  ],
})
export class AppModule {}
