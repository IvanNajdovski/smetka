import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { LogoToneModule } from './common/logo-tone/logo-tone.module.js';
import { DatabaseModule } from './modules/database/database.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { LandingModule } from './modules/landing/landing.module.js';

// The public API (dist/public): only what the read-only website needs, so
// the deployed process has no admin, auth, receipt or watchlist routes at
// all. The full API (AppModule, dist/main) stays local for apps/admin.
@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true }), DatabaseModule, LogoToneModule, HealthModule, LandingModule],
})
export class PublicModule {}
