import { Body, Controller, Get, Inject, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { sql } from 'drizzle-orm';
import { endpointSchema } from './push-endpoint.js';
import { z } from 'zod';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import type { IAuthenticatedUser } from '../../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { TDrizzleDB } from '../database/drizzle.provider.js';

const cursor = z.string().regex(/^[1-9]\d{0,17}$/);
const category = z.enum(['available', 'cheaper', 'promotion', 'weekly']);
const page = z.object({ before: cursor.optional(), kind: category.optional(), unread: z.literal('1').optional() });
const read = z.union([z.object({ id: cursor }).strict(), z.object({ through: cursor }).strict()]);
const locale = z.enum(['mk', 'en', 'sq']);
const categories = z.array(category).max(4);
const preferences = z.object({ locale, muted: categories, browserMuted: categories }).strict();

// Send only to known browser push providers. Never use a user-provided arbitrary URL.
const subscribe = z.object({
  endpoint: endpointSchema,
  locale,
  keys: z.object({ p256dh: z.string().regex(/^[\w-]{87}$/), auth: z.string().regex(/^[\w-]{22}$/) }),
});
const unsubscribe = z.object({ endpoint: endpointSchema });
type User = IAuthenticatedUser;

@Controller('notifications')
@UseGuards(JwtAuthGuard)
export class NotificationsController {
  constructor(
    @Inject('DRIZZLE_DB') private readonly db: TDrizzleDB,
    private readonly config: ConfigService,
  ) {}

  @Get()
  async list(@CurrentUser() user: User, @Query(new ZodValidationPipe(page)) query: z.infer<typeof page>) {
    const rows = await this.db.execute(sql`
      select id::text as id, day::text as day, kind,target,title,body,read_at is not null as read
      from web_notifications n where user_id=${user.sub}
      ${query.before ? sql`and n.id<${query.before}::bigint` : sql``}
      ${query.kind ? sql`and n.kind=${query.kind}` : sql``}
      ${query.unread ? sql`and read_at is null` : sql``}
      order by n.id desc limit 31
    `);
    const [counts] = await this.db.execute(sql`select count(*)::int as unread from web_notifications
      where user_id=${user.sub} and read_at is null`);
    return { items: rows.slice(0, 30), more: rows.length > 30, unread: counts.unread };
  }

  @Patch('read')
  async mark(@CurrentUser() user: User, @Body(new ZodValidationPipe(read)) body: z.infer<typeof read>) {
    await this.db.execute(sql`update web_notifications set read_at=now() where user_id=${user.sub}
      and read_at is null and ${'id' in body ? sql`id=${body.id}::bigint` : sql`id<=${body.through}::bigint`}`);
    return { ok: true };
  }

  @Get('preferences')
  async preferences(@CurrentUser() user: User) {
    const [row] = await this.db
      .execute(sql`select muted,browser_muted as "browserMuted" from notification_preferences
      where user_id=${user.sub}`);
    return {
      muted: row?.muted ?? [],
      browserMuted: row?.browserMuted ?? [],
      publicKey: this.config.get<string>('VAPID_PUBLIC_KEY') || null,
    };
  }

  @Patch('preferences')
  async update(
    @CurrentUser() user: User,
    @Body(new ZodValidationPipe(preferences)) body: z.infer<typeof preferences>,
  ) {
    await this.db.execute(sql`insert into notification_preferences(user_id,locale,muted,browser_muted)
      values(${user.sub},${body.locale},${JSON.stringify(body.muted)}::jsonb,${JSON.stringify(body.browserMuted)}::jsonb)
      on conflict(user_id) do update set locale=excluded.locale,muted=excluded.muted,browser_muted=excluded.browser_muted`);
    return { ok: true };
  }

  @Post('subscribe')
  async subscribe(
    @CurrentUser() user: User,
    @Body(new ZodValidationPipe(subscribe)) body: z.infer<typeof subscribe>,
  ) {
    await this.db.execute(sql`insert into browser_subscriptions(user_id,endpoint,p256dh,auth,locale)
      values(${user.sub},${body.endpoint},${body.keys.p256dh},${body.keys.auth},${body.locale})
      on conflict(endpoint) do update set user_id=excluded.user_id,p256dh=excluded.p256dh,auth=excluded.auth,locale=excluded.locale`);
    return { ok: true };
  }

  @Post('status')
  async status(
    @CurrentUser() user: User,
    @Body(new ZodValidationPipe(unsubscribe)) body: z.infer<typeof unsubscribe>,
  ) {
    const rows = await this.db.execute(
      sql`select 1 from browser_subscriptions where user_id=${user.sub} and endpoint=${body.endpoint}`,
    );
    return { enabled: rows.length > 0 };
  }

  @Post('unsubscribe')
  async unsubscribe(
    @CurrentUser() user: User,
    @Body(new ZodValidationPipe(unsubscribe)) body: z.infer<typeof unsubscribe>,
  ) {
    await this.db.execute(
      sql`delete from browser_subscriptions where user_id=${user.sub} and endpoint=${body.endpoint}`,
    );
    return { ok: true };
  }
}
