import { join } from 'node:path';

import fastifyStatic from '@fastify/static';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';

import { PublicModule } from './public.module.js';

// Public API for the read-only website: landing + health only (see
// public.module.ts). Start from services/api with `node dist/public`. No
// uploads (no multipart) and read-only CORS; /uploads/ is still served for
// the brand, chain and flyer images the landing routes point at.
async function bootstrap() {
  const app = await NestFactory.create<NestFastifyApplication>(PublicModule, new FastifyAdapter());
  await app.register(fastifyStatic, {
    root: join(process.cwd(), '..', '..', 'data', 'uploads'),
    prefix: '/uploads/',
  });
  app.enableCors({ methods: ['GET', 'HEAD', 'OPTIONS'] });
  await app.listen(process.env.PORT ?? 3001, '0.0.0.0');
}
await bootstrap();
