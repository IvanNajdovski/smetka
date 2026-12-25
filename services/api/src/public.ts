import { join } from 'node:path';

import fastifyStatic from '@fastify/static';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';

import { corsOrigins, PUBLIC_CORS_METHODS } from './common/cors/cors.helpers.js';
import { createAlerter } from './common/traffic/traffic-alert.helpers.js';
import { DailyUsage } from './common/traffic/daily-usage.helpers.js';
import { SYNC_EVERY_MS, TrafficStore } from './common/traffic/traffic-store.js';
import { TrafficCounter } from './common/traffic/traffic.helpers.js';
import { registerTraffic } from './common/traffic/traffic.hook.js';
import type { TDrizzleDB } from './modules/database/drizzle.provider.js';
import { PublicModule } from './public.module.js';

// Public API for the website: landing, health, reports, log in, saved products and, with
// RECEIPTS_ENABLED=true, receipt scanning (see
// public.module.ts). Start from services/api with `node dist/public`. No
// uploads (no multipart); CORS allows the methods in
// cors.helpers.ts; /uploads/ is still served for the brand, chain and flyer images
// the landing routes point at.
async function bootstrap() {
  const app = await NestFactory.create<NestFastifyApplication>(
    PublicModule,
    // up to five receipt photos sent for reading (POST /receipts, ~1 MB of base64 each) are
    // over Fastify's 1 MB default body limit
    new FastifyAdapter({ bodyLimit: 12 * 1024 * 1024 }),
  );
  await app.register(fastifyStatic, {
    root: join(process.cwd(), '..', '..', 'data', 'uploads'),
    prefix: '/uploads/',
  });
  // only the site's own origins (see cors.helpers.ts)
  app.enableCors({
    origin: corsOrigins(process.env.CORS_ORIGINS),
    methods: PUBLIC_CORS_METHODS,
  });
  // per-visitor limits and the hourly busiest-IPs log (traffic.helpers.ts),
  // and the daily ones (daily-usage.helpers.ts), which only log and alert
  // until TRAFFIC_DAILY_ENFORCE=true
  // counts saved every minute for Admin > Traffic, whose blocks are read back
  const logger = new Logger('Traffic');
  const warn = (message: string) => logger.warn(message);
  const store = new TrafficStore(app.get<TDrizzleDB>('DRIZZLE_DB'), warn);
  const usage = new DailyUsage();
  registerTraffic(app.getHttpAdapter().getInstance(), new TrafficCounter(), undefined, {
    usage,
    store,
    enforce: process.env.TRAFFIC_DAILY_ENFORCE === 'true',
    onCrossed: createAlerter(process.env.ALERT_WEBHOOK_URL, warn),
  });
  // not awaited: the site starts even when the database is slow or away
  void store.today().then((rows) => rows.forEach((r) => usage.seed(r.visitor, r.group, r.used)));
  void store.sync();
  setInterval(() => void store.sync(), SYNC_EVERY_MS).unref();
  // docker stop: the last minute's counts
  process.once('SIGTERM', () => {
    void Promise.race([store.sync(), new Promise((done) => setTimeout(done, 5_000))]).finally(() => process.exit(0));
  });
  await app.listen(process.env.PORT ?? 3001, '0.0.0.0');
}
await bootstrap();
