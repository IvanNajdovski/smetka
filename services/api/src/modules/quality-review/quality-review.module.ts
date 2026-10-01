import { Module } from '@nestjs/common';

import { DatabaseModule } from '../database/database.module.js';
import { QualityReviewController } from './quality-review.controller.js';
import { QualityReviewService } from './quality-review.service.js';

@Module({
  imports: [DatabaseModule],
  controllers: [QualityReviewController],
  providers: [QualityReviewService],
})
export class QualityReviewModule {}
