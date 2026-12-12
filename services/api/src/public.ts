import { join } from 'node:path';

import fastifyStatic from '@fastify/static';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';

import { corsOrigins } from './common/cors/cors.helpers.js';
import { registerTraffic } from './common/traffic/traffic.hook.js';
import { PublicModule } from './public.module.js';

// Public API for the website: landing, health, reports, log in, saved products and, with
// RECEIPTS_ENABLED=true, receipt scanning (see
// public.module.ts). Start from services/api with `node dist/public`. No
// uploads (no multipart); CORS allows POST and DELETE for the report,
// login and saved-product routes; /uploads/ is still served for the brand, chain and flyer images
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
    methods: ['GET', 'HEAD', 'POST', 'DELETE', 'OPTIONS'],
  });
  // per-visitor limits and the hourly busiest-IPs log (traffic.helpers.ts)
  registerTraffic(app.getHttpAdapter().getInstance());
  await app.listen(process.env.PORT ?? 3001, '0.0.0.0');
}
await bootstrap();
