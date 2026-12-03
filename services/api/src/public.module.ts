import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { LogoToneModule } from './common/logo-tone/logo-tone.module.js';
import { DatabaseModule } from './modules/database/database.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { LandingModule } from './modules/landing/landing.module.js';
import { ReceiptsModule } from './modules/receipts/receipts.module.js';
import { SiteReportsModule } from './modules/site-reports/site-reports.module.js';
import { WatchlistModule } from './modules/watchlist/watchlist.module.js';
import { ShopModule } from './modules/shop/shop.module.js';
import { ShoppingListsModule } from './modules/shopping-lists/shopping-lists.module.js';
import { PushModule } from './modules/push/push.module.js';

// The public API (dist/public): only what the website needs, so the
// deployed process has no admin routes at all. Writes: "Report a problem"
// (site-reports: POST /reports/*, rate limited, no account), and for a
// logged-in user log in and saved products (auth, watchlist). The shopping
// list's plan (shop: POST /shop/plan, rate limited, no account) and a
// logged-in user's saved lists (shopping-lists). A module the website calls
// must be listed here too, not only in AppModule, or it 404s on smetka.mk.
// Registration is refused unless AUTH_SIGNUP_ENABLED=true, and login is rate
// limited. Receipt scanning (receipts, a logged-in user's own receipts only)
// is added only with RECEIPTS_ENABLED=true, read when the process starts.
// The full API (AppModule, dist/main) stays local for apps/admin.
const RECEIPTS_ENABLED = process.env.RECEIPTS_ENABLED === 'true';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    DatabaseModule,
    LogoToneModule,
    HealthModule,
    LandingModule,
    SiteReportsModule,
    AuthModule,
    WatchlistModule,
    ShopModule,
    ShoppingListsModule,
    PushModule,
    ...(RECEIPTS_ENABLED ? [ReceiptsModule] : []),
  ],
})
export class PublicModule {}
