import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { sql } from 'drizzle-orm';
import webpush from 'web-push';
import { PushItemKindEnum } from '@smetka/shared-types';
import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { browserPushEndpointSchema } from '@smetka/validation';
import type { TPushLocale } from './push.constants.js';
import { composePush, pickPushItems, pushName, withWeeklySavings } from './push.helpers.js';
import type { IPushCandidate } from './push.helpers.js';

const logger = new Logger('WebDelivery');
type Event = { kind: string; target: string; title: string; body: string };
type Subscription = { endpoint: string; p256dh: string; auth: string; locale: TPushLocale };

export async function deliverWeb(
  db: TDrizzleDB,
  config: ConfigService,
  day: string,
  userId: string,
  fallback: TPushLocale,
  candidates: IPushCandidate[],
  lists: { id: string; saved: number }[],
) {
  const [prefs] = await db.execute<{ locale: TPushLocale; muted: string[]; browser_muted: string[] }>(sql`
    select locale,muted,browser_muted from notification_preferences where user_id=${userId}`);
  const subscriptions = await db.execute<Subscription>(sql`
    select endpoint,p256dh,auth,locale from browser_subscriptions where user_id=${userId}`);
  const locale = prefs?.locale ?? subscriptions[0]?.locale ?? fallback;
  const events: Event[] = [];
  // Keep a new listing and a price change independently, even on the same product.
  for (const kind of Object.values(PushItemKindEnum)) {
    for (const item of pickPushItems(candidates.filter((c) => c.kind === kind))) {
      const push = composePush([item], locale);
      const product = pushName(item, locale);
      const split = kind !== PushItemKindEnum.Available && push.body.startsWith(product + ' ');
      events.push({
        kind: kind === PushItemKindEnum.ListPromotion ? 'promotion' : kind,
        target: push.url,
        title: split ? product : push.title,
        body: split ? push.body.slice(product.length).trim() : push.body,
      });
    }
  }
  for (const list of lists) {
    const push = withWeeklySavings(undefined, list.saved, locale);
    events.push({
      kind: 'weekly',
      target: '/list/' + list.id,
      title: { mk: 'Заштеда на списокот', en: 'Shopping list savings', sq: 'Kursime në listë' }[locale],
      body: push.body,
    });
  }
  const enabled = events.filter((e) => !prefs?.muted.includes(e.kind));
  if (!enabled.length) return;
  const inserted = await db.execute<Event & { id: string }>(sql`
    with inserted as (insert into web_notifications(user_id,day,kind,target,title,body)
    select ${userId},${day},kind,target,title,body
    from jsonb_to_recordset(${JSON.stringify(enabled)}::jsonb) as e(kind text,target text,title text,body text)
    on conflict(user_id,day,kind,target) do nothing returning id::text,kind,target,title,body,user_id)
    select id,kind,target,title,body,pg_notify('inbox_changed',user_id::text) from inserted`);
  const alerts = inserted.filter((e) => !prefs?.browser_muted.includes(e.kind));
  const publicKey = config.get<string>('VAPID_PUBLIC_KEY');
  const privateKey = config.get<string>('VAPID_PRIVATE_KEY');
  const subject = config.get<string>('VAPID_SUBJECT');
  if (!alerts.length || !publicKey || !privateKey || !subject || config.get('PUSH_DRY_RUN') === 'true') return;
  // One browser pop-up per refresh. The inbox keeps every matched item.
  const first = alerts[0];
  const target = alerts.length === 1 ? first.target : '/notifications';
  const extra = alerts.length - 1;
  const more = extra
    ? { mk: ' и уште ', en: ' and ', sq: ' dhe ' }[locale] +
      extra +
      { mk: '', en: ' more', sq: ' të tjera' }[locale]
    : '';
  for (const sub of subscriptions) {
    if (!browserPushEndpointSchema.safeParse(sub.endpoint).success) continue;
    const url = (sub.locale === 'mk' ? '' : '/' + sub.locale) + target;
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { auth: sub.auth, p256dh: sub.p256dh } },
        JSON.stringify({ title: first.title, body: first.body + more, url, tag: 'smetka-' + first.id }),
        { TTL: 86400, timeout: 10000, vapidDetails: { publicKey, privateKey, subject } },
      );
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410)
        await db.execute(sql`delete from browser_subscriptions
        where endpoint=${sub.endpoint} and user_id=${userId} and auth=${sub.auth}`);
      else logger.warn('Browser delivery failed (' + (status ?? 'network or configuration') + ')');
    }
  }
}
