import { NestFactory } from '@nestjs/core';

import { WorkerModule } from './worker.module.js';

// Ingest worker: runs IngestSchedulerService (crons + spawned Python jobs)
// in its own process. Start from services/api with `node dist/worker`
// (systemd unit smetka-worker.service locally); the API (dist/main) no
// longer schedules anything.
async function bootstrap() {
  const app = await NestFactory.createApplicationContext(WorkerModule);
  app.enableShutdownHooks();
}
await bootstrap();
