import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { DatabaseModule } from './modules/database/database.module.js';
import { IngestSchedulerModule } from './modules/ingest-scheduler/ingest-scheduler.module.js';

// The ingest worker (dist/worker.js): the scheduler and the pipeline scripts
// it spawns, with no HTTP server. Kept out of AppModule so restarting or
// deploying the API never kills a running import or gold run.
@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true }), DatabaseModule, IngestSchedulerModule],
})
export class WorkerModule {}
