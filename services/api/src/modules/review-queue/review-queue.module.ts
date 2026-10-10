import { Module } from '@nestjs/common';

import { DatabaseModule } from '../database/database.module.js';
import { ReviewQueueController } from './review-queue.controller.js';
import { ReviewQueueService } from './review-queue.service.js';

@Module({
  imports: [DatabaseModule],
  controllers: [ReviewQueueController],
  providers: [ReviewQueueService],
})
export class ReviewQueueModule {}
