import { appendFile, mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and, eq, inArray, sql } from 'drizzle-orm';

import { PushItemKindEnum } from '@smetka/shared-types';

import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { appUsers, pushNotifications } from '../database/schema.js';
import {
  CHEAPER_MIN_DENARS,
  CHEAPER_MIN_PCT,
  EXPO_PUSH_CHUNK,
  EXPO_PUSH_TIMEOUT_MS,
  EXPO_PUSH_URL,
  PROMO_MAX_PCT,
  PROMO_MIN_PCT,
  PUSH_LOG_FILE,
} from './push.constants.js';
import type { TPushLocale } from './push.constants.js';
import { composePush, pickPushItems } from './push.helpers.js';
import type { IComposedPush, IPushCandidate } from './push.helpers.js';

type TCandidateRow = {
  user_id: string;
  locale: string;
  token: string;
  kind: PushItemKindEnum;
  gold_product_id: string;
  name: string;
  name_en: string | null;
  chain_id: string;
  chain_name: string;
  price: number;
  previous_price: number | null;
  regular_price: number | null;
};

interface IExpoTicket {
  status: 'ok' | 'error';
  id?: string;
  message?: string;
  details?: { error?: string };
}

export interface IPushRunResult {
  day: string;
  users: number;
  sent: number;
  failed: number;
  skipped: number;
}

/**
 * The daily push (docs/tasks/mobile-app.md, step 6), run by the worker once
 * the day's prices are in. Two kinds, one notification a user a day:
 * - a followed product (not muted, bell on) whose lowest price fell since
 *   the day before, or that went on promotion today at a chain the user's
 *   receipts come from (any chain without receipts);
 * - a shopping-list product that went on promotion today at one of those
 *   chains (owner, 2026-12-03: "near" = the chains from my receipts).
 * Only news since the day before counts, so a running promotion isn't sent
 * again. Each notification is stored in push_notifications (what it said,
 * the products, Expo's answer); the unique (user, day) row is claimed before
 * sending. Off unless PUSH_ENABLED=true; PUSH_DRY_RUN=true stores the rows
 * as `dry_run` without calling Expo.
 */
@Injectable()
export class PushSenderService {
  private readonly logger = new Logger(PushSenderService.name);
  private running = false;

  constructor(
    private readonly config: ConfigService,
    @Inject('DRIZZLE_DB') private readonly db: TDrizzleDB,
  ) {}

  get isEnabled(): boolean {
    return this.config.get<string>('PUSH_ENABLED') === 'true';
  }

  private get isDryRun(): boolean {
    return this.config.get<string>('PUSH_DRY_RUN') === 'true';
  }

  async sendDaily(day: string): Promise<IPushRunResult | undefined> {
    if (!this.isEnabled || this.running) return undefined;
    this.running = true;
    try {
      const result = await this.run(day);
      await this.log(
        `day=${day} users=${result.users} sent=${result.sent} failed=${result.failed} already=${result.skipped}${this.isDryRun ? ' (dry run)' : ''}`,
      );
      return result;
    } catch (error) {
      await this.log(`day=${day} error: ${error instanceof Error ? error.message : String(error)}`);
      throw error;
    } finally {
      this.running = false;
    }
  }

  private async run(day: string): Promise<IPushRunResult> {
    const rows = await this.findCandidates(day);
    const byUser = new Map<string, { locale: TPushLocale; token: string; candidates: IPushCandidate[] }>();
    for (const row of rows) {
      const user = byUser.get(row.user_id) ?? {
        locale: (['mk', 'en', 'sq'].includes(row.locale) ? row.locale : 'mk') as TPushLocale,
        token: row.token,
        candidates: [],
      };
      user.candidates.push({
        userId: row.user_id,
        kind: row.kind,
        goldProductId: row.gold_product_id,
        name: row.name,
        nameEn: row.name_en,
        chainId: row.chain_id,
        chainName: row.chain_name,
        price: Number(row.price),
        previousPrice: row.previous_price == null ? null : Number(row.previous_price),
        regularPrice: row.regular_price == null ? null : Number(row.regular_price),
      });
      byUser.set(row.user_id, user);
    }

    // claim each user's day first: a second run the same day finds it taken
    const claimed: { id: string; userId: string; token: string; push: IComposedPush }[] = [];
    let skipped = 0;
    for (const [userId, user] of byUser) {
      const push = composePush(pickPushItems(user.candidates), user.locale);
      const [row] = await this.db
        .insert(pushNotifications)
        .values({ userId, day, title: push.title, body: push.body, items: push.items, url: push.url, locale: user.locale })
        .onConflictDoNothing()
        .returning({ id: pushNotifications.id });
      if (row) claimed.push({ id: row.id, userId, token: user.token, push });
      else skipped += 1;
    }

    if (this.isDryRun) {
      if (claimed.length > 0) {
        await this.db
          .update(pushNotifications)
          .set({ status: 'dry_run' })
          .where(inArray(pushNotifications.id, claimed.map((c) => c.id)));
      }
      return { day, users: byUser.size, sent: 0, failed: 0, skipped };
    }

    let sent = 0;
    let failed = 0;
    for (let i = 0; i < claimed.length; i += EXPO_PUSH_CHUNK) {
      const chunk = claimed.slice(i, i + EXPO_PUSH_CHUNK);
      let tickets: IExpoTicket[];
      try {
        tickets = await this.postToExpo(chunk.map((c) => ({
          to: c.token,
          title: c.push.title,
          body: c.push.body,
          data: { url: c.push.url },
          sound: 'default',
          channelId: 'default',
        })));
      } catch (error) {
        const message = (error instanceof Error ? error.message : String(error)).slice(0, 500);
        await this.db
          .update(pushNotifications)
          .set({ status: 'failed', error: message })
          .where(inArray(pushNotifications.id, chunk.map((c) => c.id)));
        failed += chunk.length;
        continue;
      }
      for (const [index, claim] of chunk.entries()) {
        const ticket = tickets[index];
        if (ticket?.status === 'ok') {
          sent += 1;
          await this.db
            .update(pushNotifications)
            .set({ status: 'sent', expoTicketId: ticket.id ?? null, sentAt: new Date() })
            .where(eq(pushNotifications.id, claim.id));
          continue;
        }
        failed += 1;
        const code = ticket?.details?.error;
        await this.db
          .update(pushNotifications)
          .set({ status: 'failed', error: (code ?? ticket?.message ?? 'no ticket').slice(0, 500) })
          .where(eq(pushNotifications.id, claim.id));
        // the app was uninstalled or the token is dead: stop sending to it
        if (code === 'DeviceNotRegistered') {
          await this.db
            .update(appUsers)
            .set({ pushToken: null })
            .where(and(eq(appUsers.id, claim.userId), eq(appUsers.pushToken, claim.token)));
        }
      }
    }
    return { day, users: byUser.size, sent, failed, skipped };
  }

  private async postToExpo(messages: Record<string, unknown>[]): Promise<IExpoTicket[]> {
    const accessToken = this.config.get<string>('EXPO_ACCESS_TOKEN');
    const res = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify(messages),
      signal: AbortSignal.timeout(EXPO_PUSH_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`Expo push ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const body = (await res.json()) as { data?: IExpoTicket[] };
    return body.data ?? [];
  }

  /**
   * Every reason to notify each user with a push token for `day`, against
   * the latest earlier price day. Prices as the site shows them: released
   * gold, enabled chains, first-class rows, unconfirmed prices left out.
   * Nothing on the first price day there is (no day before to compare).
   */
  private async findCandidates(day: string): Promise<TCandidateRow[]> {
    const rows = await this.db.execute<TCandidateRow>(sql`
      with prev_day as (select max(day) as d from gold_chain_prices where day < ${day}::date),
      users as (
        select id, coalesce(push_locale, 'mk') as locale, push_token as token
        from app_users where push_token is not null
      ),
      my_chains as (
        select distinct r.user_id, r.chain_id from receipts r
        join users u on u.id = r.user_id
        where r.saved and r.chain_id is not null
      ),
      priced as (
        select g.day, g.chain_id, g.gold_product_id, g.price, g.regular
        from gold_chain_prices g
        join chains c on c.id = g.chain_id and c.enabled
        join gold_products gp on gp.id = g.gold_product_id and gp.status = 'released'
        where g.day in (${day}::date, (select d from prev_day)) and not g.second_class
          and not exists (
            select 1 from unconfirmed_prices up
            where up.day = g.day and up.chain_id = g.chain_id and up.gold_product_id = g.gold_product_id
          )
      ),
      today as (select * from priced where day = ${day}::date),
      prev as (select * from priced where day = (select d from prev_day)),
      best_today as (select gold_product_id, min(price) as price from today group by 1),
      best_prev as (select gold_product_id, min(price) as price from prev group by 1),
      promo_new as (
        select t.* from today t
        where t.regular is not null and t.regular > 0
          and round(100 * (1 - t.price / t.regular)) between ${PROMO_MIN_PCT} and ${PROMO_MAX_PCT}
          and not exists (
            select 1 from prev p
            where p.chain_id = t.chain_id and p.gold_product_id = t.gold_product_id and p.regular is not null
          )
      ),
      followed as (
        select ups.user_id, ups.gold_product_id from user_product_stats ups
        join users u on u.id = ups.user_id
        where not ups.muted and ups.notify
      ),
      listed as (
        select distinct x.user_id, x.gold_product_id from (
          select sl.user_id,
                 case when line->>'id' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                      then (line->>'id')::uuid end as gold_product_id
          from shopping_lists sl
          join users u on u.id = sl.user_id
          cross join lateral jsonb_array_elements(sl.items) as line
        ) x where x.gold_product_id is not null
      ),
      reasons as (
        select f.user_id, ${PushItemKindEnum.Cheaper}::text as kind, f.gold_product_id,
               (select t.chain_id from today t
                where t.gold_product_id = f.gold_product_id and t.price = bt.price
                order by t.chain_id limit 1) as chain_id,
               bt.price, bp.price as previous_price, null::float8 as regular_price
        from followed f
        join best_today bt on bt.gold_product_id = f.gold_product_id
        join best_prev bp on bp.gold_product_id = f.gold_product_id
        where bt.price <= bp.price * (1 - ${CHEAPER_MIN_PCT}::float8 / 100)
          and bp.price - bt.price >= ${CHEAPER_MIN_DENARS}
        union all
        select f.user_id, ${PushItemKindEnum.Promotion}::text, f.gold_product_id, p.chain_id, p.price, null, p.regular
        from followed f
        join promo_new p on p.gold_product_id = f.gold_product_id
        where not exists (select 1 from my_chains m where m.user_id = f.user_id)
           or exists (select 1 from my_chains m where m.user_id = f.user_id and m.chain_id = p.chain_id)
        union all
        select l.user_id, ${PushItemKindEnum.ListPromotion}::text, l.gold_product_id, p.chain_id, p.price, null, p.regular
        from listed l
        join promo_new p on p.gold_product_id = l.gold_product_id
        where exists (select 1 from my_chains m where m.user_id = l.user_id and m.chain_id = p.chain_id)
      )
      select r.user_id, u.locale, u.token, r.kind, r.gold_product_id,
             gp.canonical_name as name, gp.canonical_name_en as name_en,
             r.chain_id, c.name as chain_name, r.price, r.previous_price, r.regular_price
      from reasons r
      join users u on u.id = r.user_id
      join gold_products gp on gp.id = r.gold_product_id
      join chains c on c.id = r.chain_id
      where (select d from prev_day) is not null
    `);
    return [...rows];
  }

  private async log(line: string): Promise<void> {
    this.logger.log(`push: ${line}`);
    const logsDir = resolve(this.config.get<string>('INGEST_LOGS_DIR') ?? join(process.cwd(), '..', '..', 'data', 'logs'));
    try {
      await mkdir(logsDir, { recursive: true });
      await appendFile(join(logsDir, PUSH_LOG_FILE), `${new Date().toISOString()} ${line}\n`);
    } catch {
      // the log file is a convenience; the rows are the record
    }
  }
}
