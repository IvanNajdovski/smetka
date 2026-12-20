import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import type { FastifyReply } from 'fastify';
import type postgres from 'postgres';
import { z } from 'zod';
import { Body, Controller, Get, Inject, Patch, Post, Query, Res, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { sql } from 'drizzle-orm';
import {
  browserEndpointSchema,
  browserSubscriptionSchema,
  markNotificationsReadSchema,
  notificationPageQuerySchema,
  notificationPreferencesSchema,
} from '@smetka/validation';
import type {
  TBrowserEndpointInput,
  TBrowserSubscriptionInput,
  TMarkNotificationsReadInput,
  TNotificationPageQuery,
  TNotificationPreferencesInput,
} from '@smetka/validation';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import type { IAuthenticatedUser } from '../../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { TDrizzleDB } from '../database/drizzle.provider.js';

type User = IAuthenticatedUser;

@Controller('notifications')
@UseGuards(JwtAuthGuard)
export class NotificationsController {
  constructor(
    @Inject('DRIZZLE_DB') private readonly db: TDrizzleDB,
    private readonly config: ConfigService,
  ) {}

  private readonly changes = new EventEmitter().setMaxListeners(0);
  private listening?: Promise<unknown>;

  @Get('stream')
  async stream(@CurrentUser() user: User, @Res() reply: FastifyReply) {
    // One PostgreSQL listener per API process, shared by all tabs.
    const client = (this.db as TDrizzleDB & { $client: postgres.Sql }).$client;
    this.listening ??= client.listen('inbox_changed',
      (id) => this.changes.emit(id),
      () => this.changes.emit('resync'),
    ).catch((error) => {
      this.listening = undefined;
      throw error;
    });
    await this.listening;
    if (reply.raw.destroyed) return;
    const body = new PassThrough();
    const write = (frame: string) => {
      if (!body.writableEnded && !body.write(frame)) body.end();
    };
    const changed = () => write('data: changed\n\n');
    const ready = () => write('data: ready\n\n');
    this.changes.on(user.sub, changed);
    this.changes.on('resync', ready);
    const heartbeat = setInterval(() => write(': heartbeat\n\n'), 20000);
    // Recheck the session periodically and never outlive the signed token.
    const expiry = (user.exp ?? Infinity) * 1000 - Date.now();
    const timeout = setTimeout(() => body.end(), Math.min(expiry, 300000));
    reply.raw.once('close', () => {
      clearInterval(heartbeat);
      clearTimeout(timeout);
      this.changes.off(user.sub, changed);
      this.changes.off('resync', ready);
      body.destroy();
    });
    ready();
    return reply.type('text/event-stream').header('Cache-Control', 'private, no-store, no-transform')
      .header('X-Accel-Buffering', 'no').send(body);
  }

  @Get('missed')
  async missed(@CurrentUser() user: User,
    @Query('after', new ZodValidationPipe(z.string().regex(/^(0|[1-9]\d{0,17})$/))) after: string) {
    return this.page(user, {}, after);
  }

  @Get()
  async list(@CurrentUser() user: User, @Query(new ZodValidationPipe(notificationPageQuerySchema)) query: TNotificationPageQuery) {
    return this.page(user, query);
  }

  private async page(user: User, query: TNotificationPageQuery, after?: string) {
    const rows = await this.db.execute(sql`
      select id::text as id, day::text as day, kind,target,title,body,read_at is not null as read
      from web_notifications n where user_id=${user.sub}
      ${after ? sql`and n.id>${after}::bigint` : sql``}
      ${query.before ? sql`and n.id<${query.before}::bigint` : sql``}
      ${query.kind ? sql`and n.kind in (${sql.join(query.kind.split(',').map((type) => sql`${type}`), sql`, `)})` : sql``}
      ${query.unread ? sql`and read_at is null` : sql``}
      order by n.id ${after ? sql`asc` : sql`desc`} limit 31
    `);
    const [counts] = await this.db.execute(sql`select count(*)::int as unread from web_notifications
      where user_id=${user.sub} and read_at is null`);
    return { items: rows.slice(0, 30), more: rows.length > 30, unread: counts.unread };
  }

  @Patch('read')
  async mark(@CurrentUser() user: User, @Body(new ZodValidationPipe(markNotificationsReadSchema)) body: TMarkNotificationsReadInput) {
    await this.db.execute(sql`with changed as (update web_notifications set read_at=now() where user_id=${user.sub}
      and read_at is null and ${'id' in body ? sql`id=${body.id}::bigint` : sql`id<=${body.through}::bigint`} returning user_id)
      select pg_notify('inbox_changed', user_id::text) from changed limit 1`);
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
    @Body(new ZodValidationPipe(notificationPreferencesSchema)) body: TNotificationPreferencesInput,
  ) {
    await this.db.execute(sql`insert into notification_preferences(user_id,locale,muted,browser_muted)
      values(${user.sub},${body.locale},${JSON.stringify(body.muted)}::jsonb,${JSON.stringify(body.browserMuted)}::jsonb)
      on conflict(user_id) do update set locale=excluded.locale,muted=excluded.muted,browser_muted=excluded.browser_muted`);
    return { ok: true };
  }

  @Post('subscribe')
  async subscribe(
    @CurrentUser() user: User,
    @Body(new ZodValidationPipe(browserSubscriptionSchema)) body: TBrowserSubscriptionInput,
  ) {
    await this.db.execute(sql`insert into browser_subscriptions(user_id,endpoint,p256dh,auth,locale)
      values(${user.sub},${body.endpoint},${body.keys.p256dh},${body.keys.auth},${body.locale})
      on conflict(endpoint) do update set user_id=excluded.user_id,p256dh=excluded.p256dh,auth=excluded.auth,locale=excluded.locale`);
    return { ok: true };
  }

  @Post('status')
  async status(
    @CurrentUser() user: User,
    @Body(new ZodValidationPipe(browserEndpointSchema)) body: TBrowserEndpointInput,
  ) {
    const rows = await this.db.execute(
      sql`select 1 from browser_subscriptions where user_id=${user.sub} and endpoint=${body.endpoint}`,
    );
    return { enabled: rows.length > 0 };
  }

  @Post('unsubscribe')
  async unsubscribe(
    @CurrentUser() user: User,
    @Body(new ZodValidationPipe(browserEndpointSchema)) body: TBrowserEndpointInput,
  ) {
    await this.db.execute(
      sql`delete from browser_subscriptions where user_id=${user.sub} and endpoint=${body.endpoint}`,
    );
    return { ok: true };
  }
}
