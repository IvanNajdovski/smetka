import { join } from 'node:path';

import fastifyMultipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import { NestFactory } from '@nestjs/core';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';

import { MAX_IMAGE_UPLOAD_BYTES } from './common/storage/image-storage.helpers.js';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    // up to five receipt photos sent for reading (POST /receipts, ~1 MB of base64 each)
    new FastifyAdapter({ bodyLimit: 12 * 1024 * 1024 }),
  );
  // brand logo/image uploads (catalog-admin's Brands page) — same cap
  // image-storage.helpers.ts's own MAX_IMAGE_UPLOAD_BYTES uses, so the
  // two never drift apart; real uploads are auto-shrunk by sharp anyway
  // (see that file), this is just a sane pre-processing ceiling.
  await app.register(fastifyMultipart, {
    limits: { fileSize: MAX_IMAGE_UPLOAD_BYTES },
  });
  // served at /uploads/brands/* — same repo-root data/ convention as
  // data/archive, data/db-snapshots, data/logs (all gitignored, see root
  // .gitignore); this directory holds manually-uploaded brand images
  // specifically, not services/ingest's own automated favicon/og:image
  // URLs (those stay external, never downloaded).
  await app.register(fastifyStatic, {
    root: join(process.cwd(), '..', '..', 'data', 'uploads'),
    prefix: '/uploads/',
  });
  // @fastify/cors's own default `methods` is literally 'GET,HEAD,POST' (not
  // the full method set the way Express's cors package defaults) -- with no
  // explicit methods list, enableCors() silently CORS-blocked every DELETE/
  // PATCH from a real browser (curl ignores CORS entirely, which is exactly
  // why this stayed hidden through backend verification: every DELETE/PATCH
  // route tested fine over curl and failed from the browser with no
  // application-level error anywhere, since the request never even reached
  // Nest -- the browser refused to send it after seeing the preflight
  // response's restrictive Access-Control-Allow-Methods list). Real bug
  // found live 2026-09-02, first surfaced by catalog-admin's remove-alias
  // (DELETE) and merge (POST-with-JSON, which also needs a preflight) —
  // watchlist's own DELETE route had the identical latent bug, just never
  // exercised by a real frontend yet.
  app.enableCors({ methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'] });
  await app.listen(process.env.PORT ?? 3001, '0.0.0.0');
}
await bootstrap();
