import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';

import { PushSenderModule } from '../push/push-sender.module.js';
import { IngestSchedulerService } from './ingest-scheduler.service.js';

@Module({
  imports: [ScheduleModule.forRoot(), PushSenderModule],
  providers: [IngestSchedulerService],
})
export class IngestSchedulerModule {}
