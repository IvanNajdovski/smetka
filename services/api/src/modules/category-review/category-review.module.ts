import { Module } from '@nestjs/common';

import { DatabaseModule } from '../database/database.module.js';
import { CategoryReviewController } from './category-review.controller.js';
import { CategoryReviewService } from './category-review.service.js';

@Module({
  imports: [DatabaseModule],
  controllers: [CategoryReviewController],
  providers: [CategoryReviewService],
})
export class CategoryReviewModule {}
