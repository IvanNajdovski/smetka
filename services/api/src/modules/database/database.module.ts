import { Global, Module } from '@nestjs/common';

import { DrizzleProvider } from './drizzle.provider.js';

// Global: DRIZZLE_DB is a single shared connection every module needs, and
// ReceiptsModule/WatchlistModule were both found live (2026-09-02, trying
// to boot MergeReviewModule) to never actually import this module despite
// apparently working before — NestJS DI is per-module-encapsulated unless
// either the consumer imports the exporting module or the exporting module
// is @Global(), so those two were relying on behavior that doesn't exist
// and the app couldn't actually boot with every module wired together.
// @Global() fixes both pre-existing modules, not just the new one.
@Global()
@Module({
  providers: [DrizzleProvider],
  exports: [DrizzleProvider],
})
export class DatabaseModule {}
