import { Controller, Get, Inject } from '@nestjs/common';
import { sql } from 'drizzle-orm';

import type { TDrizzleDB } from '../database/drizzle.provider.js';

@Controller('health')
export class HealthController {
  constructor(@Inject('DRIZZLE_DB') private readonly db: TDrizzleDB) {}

  @Get()
  async check() {
    await this.db.execute(sql`select 1`);
    return { status: 'ok' };
  }
}
