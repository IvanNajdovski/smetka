import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';

import { IngestSchedulerService } from './ingest-scheduler.service.js';

@Module({
  imports: [ScheduleModule.forRoot()],
  providers: [IngestSchedulerService],
})
export class IngestSchedulerModule {}
