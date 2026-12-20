import fastify from 'fastify';
import { readFile } from 'node:fs/promises';
import { ConfigService } from '@nestjs/config';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { expect, it, vi } from 'vitest';
import webpush from 'web-push';
import type { IAuthenticatedUser } from '../../common/guards/jwt-auth.guard.js';
import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { NotificationsController } from './notifications.controller.js';
import { browserPushEndpointSchema as endpointSchema } from '@smetka/validation';
import { deliverWeb } from './web-delivery.js';
import { PushItemKindEnum } from '@smetka/shared-types';

it('only accepts HTTPS push endpoints belonging to browser vendors', () => {
  expect(endpointSchema.safeParse('https://fcm.googleapis.com/fcm/send/abc').success).toBe(true);
  for (const host of [
    'invalid',
    'http://fcm.googleapis.com',
    'https://127.0.0.1',
    'https://fcm.googleapis.com.example.org',
    'https://example.net',
    'https://web.push.apple.com:8080',
  ]) {
    expect(endpointSchema.safeParse(host).success).toBe(false);
  }
});

it.skipIf(!process.env.SAVINGS_TEST_SOCKET)(
  'isolates inboxes, handles read cursors, preferences, duplicate events and expired browser subscriptions',
  async () => {
    const pg = postgres({ host: process.env.SAVINGS_TEST_SOCKET, database: 'postgres', max: 1 });
    const db = drizzle(pg) as TDrizzleDB;
    const id = '11111111-1111-4111-8111-111111111111';
    const other = '22222222-2222-4222-8222-222222222222';
    const owner = { sub: id } as IAuthenticatedUser;
    const stranger = { sub: other } as IAuthenticatedUser;
    const config = new ConfigService({
      VAPID_PUBLIC_KEY: 'test',
      VAPID_PRIVATE_KEY: 'test',
      VAPID_SUBJECT: 'https://smetka.mk',
      PUSH_DRY_RUN: 'false',
    });
    const api = new NotificationsController(db, config);
    const send = vi
      .spyOn(webpush, 'sendNotification')
      .mockResolvedValue({ statusCode: 201, headers: {}, body: '' });
    const endpoint = 'https://fcm.googleapis.com/fcm/send/example';
    try {
      await pg.unsafe(
        'begin;create schema notification_test;set local search_path=notification_test;create table app_users(id uuid primary key);',
      );
      await pg`insert into app_users values(${id}),(${other})`;
      await pg.unsafe(await readFile('drizzle/0105_web_notifications.sql', 'utf8'));
      await api.subscribe(owner, {
        endpoint,
        keys: { auth: 'a'.repeat(22), p256dh: 'b'.repeat(87) },
        locale: 'en',
      });
      await api.unsubscribe(stranger, { endpoint });
      expect(await api.status(owner, { endpoint })).toEqual({ enabled: true });
      const publish = (day: string) =>
        deliverWeb(
          db,
          config,
          day,
          id,
          'mk',
          [
            {
              userId: id,
              kind: PushItemKindEnum.Available,
              goldProductId: other,
              name: 'Млеко',
              nameEn: 'Milk',
              price: 59,
              chainName: 'A',
              chainId: id,
            },
          ],
          [{ id, saved: 25 }],
        );
      await publish('2026-12-14');
      await publish('2026-12-14');
      expect(send).toHaveBeenCalledTimes(1);
      const first = await api.list(owner, {});
      expect(first.unread).toBe(2);
      expect((await api.list(owner, { kind: 'weekly' })).items).toMatchObject([{ target: '/list/' + id }]);
      expect(first.items.map((i) => i.target).sort()).toEqual(['/list/' + id, '/products/' + other]);
      expect((await api.list(stranger, {})).items).toHaveLength(0);
      const through = String(first.items[0].id);
      await api.mark(stranger, { through });
      expect((await api.list(owner, {})).unread).toBe(2);
      await api.mark(owner, { id: through });
      expect((await api.list(owner, { unread: '1' })).items).toHaveLength(1);
      expect((await api.list(owner, {})).unread).toBe(1);
      await api.update(owner, { locale: 'mk', muted: ['weekly'], browserMuted: ['available'] });
      await publish('2026-12-21');
      expect(send).toHaveBeenCalledTimes(1);
      await api.mark(owner, { through });
      expect((await api.list(owner, {})).unread).toBe(1);
      expect((await api.list(owner, { before: through })).items).toHaveLength(1);
      await api.update(owner, { locale: 'en', muted: ['weekly'], browserMuted: [] });
      send.mockRejectedValueOnce({ statusCode: 410 });
      await publish('2026-12-28');
      expect(await api.status(owner, { endpoint })).toEqual({ enabled: false });
      expect(JSON.parse(send.mock.calls[1][1] as string).url).toBe('/en/products/' + other);
      await pg`insert into web_notifications(user_id,day,kind,target,title,body)
        select ${id}, current_date, 'weekly', i::text, 'a', 'b' from generate_series(1,31) i`;
      const missed = await api.missed(owner, through);
      expect(missed.more).toBe(true);
      expect(missed.items).toHaveLength(30);
      expect(Number(missed.items[0].id)).toBeGreaterThan(Number(through));
      const next = await api.missed(owner, String(missed.items[29].id));
      expect(next.more).toBe(false);
      expect(next.items.at(-1)?.target).toBe("31");
      expect((await api.missed(stranger, "0")).items).toEqual([]);
    } finally {
      send.mockRestore();
      await pg`rollback`;
      await pg.end();
    }
  },
  60000,
);

it.skipIf(!process.env.SAVINGS_TEST_SOCKET)('streams only committed changes for the signed-in account', async () => {
  const pg = postgres({ host: process.env.SAVINGS_TEST_SOCKET, database: 'postgres', max: 1 });
  const api = new NotificationsController(drizzle(pg) as TDrizzleDB, new ConfigService());
  const app = fastify();
  const owner = { sub: '11111111-1111-4111-8111-111111111111' } as IAuthenticatedUser;
  app.get('/', (_, reply) => api.stream(owner, reply));
  const controller = new AbortController();
  try {
    const url = await app.listen({ host: '127.0.0.1', port: 0 });
    const response = await fetch(url, { signal: controller.signal });
    expect(response.headers.get('content-type')).toContain('text/event-stream');
    const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
    expect((await reader.read()).value).toBe('data: ready\n\n');
    await pg`select pg_notify('inbox_changed', '22222222-2222-4222-8222-222222222222')`;
    await pg`select pg_notify('inbox_changed', ${owner.sub})`;
    await pg`select pg_notify('inbox_changed', ${owner.sub})`;
    let frames = '';
    while (frames.split('changed').length < 3) frames += (await reader.read()).value;
    expect(frames).toBe('data: changed\n\ndata: changed\n\n');
  } finally {
    controller.abort();
    await app.close();
    await pg.end();
  }
});
