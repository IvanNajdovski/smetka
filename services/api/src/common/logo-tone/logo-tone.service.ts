import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';

import type { TDrizzleDB } from '../../modules/database/drizzle.provider.js';

/** how long the set of dark-plate logo URLs is reused before a reload */
const LOGO_TONE_TTL_MS = 10 * 60 * 1000;

/** The logo URLs (brands, chains, manufacturers) flagged `logo_on_dark`,
 *  loaded once and reused for 10 minutes; an upload calls `invalidate()`. */
@Injectable()
export class LogoToneService {
  private value: ReadonlySet<string> = new Set();
  private loadedAt = 0;
  private pending: Promise<ReadonlySet<string>> | null = null;

  constructor(@Inject('DRIZZLE_DB') private readonly db: TDrizzleDB) {}

  async onDark(): Promise<ReadonlySet<string>> {
    if (Date.now() - this.loadedAt < LOGO_TONE_TTL_MS) return this.value;
    this.pending ??= this.load().finally(() => {
      this.pending = null;
    });
    return this.pending;
  }

  invalidate(): void {
    this.loadedAt = 0;
  }

  private async load(): Promise<ReadonlySet<string>> {
    const rows = await this.db.execute<{ logo_url: string }>(sql`
      select logo_url from brands where logo_on_dark and logo_url is not null
      union select logo_url from chains where logo_on_dark and logo_url is not null
      union select logo_url from manufacturers where logo_on_dark and logo_url is not null
    `);
    this.value = new Set(rows.map((r) => r.logo_url));
    this.loadedAt = Date.now();
    return this.value;
  }
}
