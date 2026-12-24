import { join } from 'node:path';

import fastifyStatic from '@fastify/static';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';

import { corsOrigins, PUBLIC_CORS_METHODS } from './common/cors/cors.helpers.js';
import { createAlerter } from './common/traffic/traffic-alert.helpers.js';
import { TrafficCounter } from './common/traffic/traffic.helpers.js';
import { registerTraffic } from './common/traffic/traffic.hook.js';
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
    // a receipt photo sent for reading (POST /receipts, ~1 MB of base64) is
    // over Fastify's 1 MB default body limit
    new FastifyAdapter({ bodyLimit: 6 * 1024 * 1024 }),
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
  const logger = new Logger('Traffic');
  registerTraffic(app.getHttpAdapter().getInstance(), new TrafficCounter(), undefined, {
    enforce: process.env.TRAFFIC_DAILY_ENFORCE === 'true',
    onCrossed: createAlerter(process.env.ALERT_WEBHOOK_URL, (message) => logger.warn(message)),
  });
  await app.listen(process.env.PORT ?? 3001, '0.0.0.0');
}
await bootstrap();
