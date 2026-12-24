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
import { deliverWeb } from './web-delivery.js';
import { basketPrices } from '../watchlist/savings.js';
import { composePush, pickPushItems, withWeeklySavings } from './push.helpers.js';
import type { IComposedPush, IPushCandidate } from './push.helpers.js';

type TCandidateRow = {
  user_id: string;
  locale: string;
  token: string | null;
  kind: PushItemKindEnum;
  gold_product_id: string;
  name: string;
  name_en: string | null;
  chain_id: string;
  chain_name: string;
  branches?: IPushCandidate['branches'];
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

  private get webEnabled(): boolean {
    return this.config.get<string>('WEB_NOTIFICATIONS_ENABLED') === 'true';
  }

  get isEnabled(): boolean {
    return this.webEnabled || this.config.get<string>('PUSH_ENABLED') === 'true';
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
    const rows = [...await this.findCandidates(day), ...await this.newListings(day)];
    const byUser = new Map<string, { locale: TPushLocale; token: string | null; candidates: IPushCandidate[] }>();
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
        branches: row.branches,
        price: Number(row.price),
        previousPrice: row.previous_price == null ? null : Number(row.previous_price),
        regularPrice: row.regular_price == null ? null : Number(row.regular_price),
      });
      byUser.set(row.user_id, user);
    }

    const weekly = new Map<string, number>();
    const lists = new Map<string, { id:string; saved:number }[]>();
    if (new Date(day).getUTCDay() === 1) {
      for (const row of await basketPrices(this.db, day, undefined, this.webEnabled)) {
        if (row.previous == null || row.current == null) continue;
        const saved = Math.round((row.previous - row.current) * 100) / 100;
        if (saved > 0) lists.set(row.user_id,[...(lists.get(row.user_id)??[]),{id:row.id,saved}]);
        if (saved <= (weekly.get(row.user_id) ?? 0)) continue;
        weekly.set(row.user_id, saved);
        if (!byUser.has(row.user_id)) byUser.set(row.user_id, {
          locale: row.locale === 'en' || row.locale === 'sq' ? row.locale : 'mk',
          token: row.token, candidates: [],
        });
      }
    }

    // claim each user's day first: a second run the same day finds it taken
    const claimed: { id: string; userId: string; token: string; push: IComposedPush }[] = [];
    let skipped = 0;
    for (const [userId, user] of byUser) {
      if (this.webEnabled) {
        try {
          await deliverWeb(this.db, this.config, day, userId, user.locale, user.candidates, lists.get(userId) ?? []);
        } catch {
          this.logger.error('Web inbox update failed. Retry the daily run.');
        }
      }
      if (!user.token || this.config.get('PUSH_ENABLED') !== 'true') continue;
      const deals = user.candidates.length ? composePush(pickPushItems(user.candidates), user.locale) : undefined;
      const savings = weekly.get(userId);
      const push = savings ? withWeeklySavings(deals, savings, user.locale) : deals!;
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
        from app_users where (push_token is not null or ${this.webEnabled})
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
        where g.day in (${day}::date, (select d from prev_day)) and not g.second_class and not g.short_dated and not g.reduced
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
        where not ups.muted and ups.notify and not coalesce((ups.availability_alert->>'only')::boolean,false)
          and ups.alert_target is null
      ),
      rules as (
        select ups.*, ${day}::date as today,
          ${day}::date-(case when ups.alert_weekly then 7 else 1 end) as baseline
        from user_product_stats ups join users u on u.id=ups.user_id
        join gold_products gp on gp.id=ups.gold_product_id and gp.status='released'
        where not ups.muted and ups.notify and not coalesce((ups.availability_alert->>'only')::boolean,false)
          and ups.alert_target is not null
          and (not ups.alert_weekly or extract(isodow from ${day}::date)=1)
      ),
      offers as (
        select f.user_id,f.gold_product_id,g.day,g.chain_id,g.price
        from rules f join gold_chain_prices g on g.gold_product_id=f.gold_product_id
          and g.day in (f.today,f.baseline) and not g.second_class and not g.short_dated and not g.reduced
        where f.alert_store is null and (f.alert_chain is null or g.chain_id=f.alert_chain)
        union all
        select f.user_id,f.gold_product_id,d.day,st.chain_id,p.price::float8
        from rules f join stores st on st.id=f.alert_store and st.chain_id=f.alert_chain
        cross join lateral (values (f.today),(f.baseline)) d(day)
        join silver_products_gold_product l on l.gold_product_id=f.gold_product_id
        join silver_products s on s.id=l.silver_product_id and s.check_status in ('legacy','checked')
        join raw_products r on r.silver_product_id=s.id and not r.second_class and not r.short_dated and not r.reduced
        join prices p on p.raw_product_id=r.id and p.price>0.2
        join price_stores ps on ps.price_id=p.id and ps.store_no=st.store_no
          and d.day between ps.first_seen and ps.last_seen
        where not st.locator_only and not st.excluded_from_comparison
          and coalesce(st.business_status,'') not in ('CLOSED_PERMANENTLY','CLOSED_TEMPORARILY')
      ),
      best as (
        select distinct on (o.user_id,o.gold_product_id,o.day) o.*
        from offers o join chains c on c.id=o.chain_id and c.enabled
        where not exists (select 1 from unconfirmed_prices x
          where x.day=o.day and x.chain_id=o.chain_id and x.gold_product_id=o.gold_product_id)
        order by o.user_id,o.gold_product_id,o.day,o.price,o.chain_id
      ),
      custom as (
        select t.user_id,t.gold_product_id,t.chain_id,t.price,p.price as previous_price
        from rules f
        join best t on t.user_id=f.user_id and t.gold_product_id=f.gold_product_id and t.day=f.today
        join best p on p.user_id=f.user_id and p.gold_product_id=f.gold_product_id and p.day=f.baseline
        where (f.alert_target=0 and t.price<p.price)
           or (t.price<=f.alert_target and p.price>f.alert_target)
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
        select user_id, ${PushItemKindEnum.Cheaper}::text as kind, gold_product_id, chain_id,
          price, previous_price, null::float8 as regular_price from custom
        union all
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

  // Compare with the last feed for EACH branch. A skipped file must not
  // masquerade as an absence. An empty selection means chain-level changes.
  private async newListings(day: string): Promise<TCandidateRow[]> {
    const rows = await this.db.execute<TCandidateRow>(sql`
      with watched as (
        select ups.user_id, ups.gold_product_id, u.push_token as token, u.push_locale as locale,
          c.id as chain_id, c.name as chain_name, ups.availability_alert->'stores' as branches,
          gp.canonical_name as name, gp.canonical_name_en as name_en
        from user_product_stats ups
        join app_users u on u.id=ups.user_id and (u.push_token is not null or ${this.webEnabled})
        join gold_products gp on gp.id=ups.gold_product_id and gp.status='released'
        join chains c on c.id=(ups.availability_alert->>'chain')::uuid and c.enabled
        where ups.availability_alert is not null and ups.notify and not ups.muted
          and not exists (select 1 from unconfirmed_prices x where x.day=${day}::date
            and x.chain_id=c.id and x.gold_product_id=ups.gold_product_id)
      ), branch_prices as (
        select w.user_id,w.gold_product_id,st.id,concat_ws(' · ',nullif(st.name,''),nullif(nullif(st.address,''),st.name)) as label,
          min(p.price) filter(where ${day}::date between ps.first_seen and ps.last_seen) as price
        from watched w
        cross join lateral jsonb_array_elements_text(w.branches) branch
        join stores st on st.id=branch.value::uuid and st.chain_id=w.chain_id
        join store_days sd on sd.store_no=st.store_no and sd.day=${day}::date
        cross join lateral (select max(day) as last_day from store_days
          where store_no=st.store_no and day<sd.day) prior
        join silver_products_gold_product l on l.gold_product_id=w.gold_product_id
        join silver_products s on s.id=l.silver_product_id and s.check_status in ('legacy','checked')
        join raw_products r on r.silver_product_id=s.id and not r.second_class and not r.short_dated and not r.reduced
        join prices p on p.raw_product_id=r.id and p.price>0.2
        join price_stores ps on ps.price_id=p.id and ps.store_no=st.store_no
          and (sd.day between ps.first_seen and ps.last_seen or prior.last_day between ps.first_seen and ps.last_seen)
        where not st.locator_only and not st.excluded_from_comparison
          and coalesce(st.business_status,'') not in ('CLOSED_PERMANENTLY','CLOSED_TEMPORARILY')
        group by w.user_id,w.gold_product_id,st.id
        having not bool_or(coalesce(prior.last_day between ps.first_seen and ps.last_seen,false))
      ), changes as (
        select user_id,gold_product_id,min(price) as price,
          jsonb_agg(jsonb_build_object('id',id,'label',label,'price',price) order by price,label) as branches
        from branch_prices where price is not null group by user_id,gold_product_id
        union all
        select w.user_id,w.gold_product_id,g.price,null
        from watched w join gold_chain_prices g on g.chain_id=w.chain_id and g.gold_product_id=w.gold_product_id
          and g.day=${day}::date and not g.second_class and not g.short_dated and not g.reduced and g.price>0.2
        where w.branches='[]'::jsonb and not exists (
          select 1 from gold_chain_prices old where old.chain_id=w.chain_id
            and old.gold_product_id=w.gold_product_id and not old.second_class and not old.short_dated and not old.reduced
            and old.day=(select max(day) from chain_day_stores where chain_id=w.chain_id and day<g.day and stores>0)
        )
      )
      select w.user_id,w.gold_product_id,w.name,w.name_en,w.token,w.locale,w.chain_id,
        w.chain_name,ch.price,ch.branches,
        ${PushItemKindEnum.Available}::text as kind,null as previous_price,null as regular_price
      from changes ch join watched w using(user_id,gold_product_id)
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
