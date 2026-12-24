import { readFile } from 'node:fs/promises';
import { ConfigService } from '@nestjs/config';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { expect, it } from 'vitest';
import type { IAuthenticatedUser } from '../../common/guards/jwt-auth.guard.js';
import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { PushSenderService } from '../push/push-sender.service.js';
import { UserSettingsController } from './user-settings.controller.js';
import { SavingsController } from './savings.controller.js';
import { basketPrices } from './savings.js';

// Run against an isolated test cluster. All tables are connection-local.
it.skipIf(!process.env.SAVINGS_TEST_SOCKET)(
  'prices equivalent baskets and claims one Monday push per owner',
  async () => {
    const pg = postgres({ host: process.env.SAVINGS_TEST_SOCKET, database: 'postgres', max: 1 });
    const db = drizzle(pg) as TDrizzleDB;
    const id = '11111111-1111-4111-8111-111111111111';
    const other = '22222222-2222-4222-8222-222222222222';
    const user = { sub: id } as IAuthenticatedUser;
    const day = '2026-12-14';
    try {
      await pg.unsafe(`
      begin;
      create schema savings_test;
      set local search_path=savings_test;
      create function resolve_list_items(jsonb) returns jsonb language sql as 'select $1';
      create temp table stores(id uuid primary key,chain_id uuid,store_no int,town text,name text,address text,
        excluded_from_comparison boolean default false, locator_only boolean default false,business_status text);
      create temp table silver_products_gold_product(gold_product_id uuid,silver_product_id int);
      create temp table silver_products(id int,check_status text);
      create temp table raw_products(id int,silver_product_id int,second_class boolean,short_dated boolean default false, reduced boolean default false);
      create temp table prices(id int,raw_product_id int,price float8);
      create temp table store_days(store_no int,day date);
      create temp table chain_day_stores(chain_id uuid,day date, stores int);
      create temp table price_stores(price_id int,store_no int,first_seen date,last_seen date);
      insert into stores(id,chain_id,store_no) values ('${id}','${id}',1);
      insert into silver_products_gold_product values ('${id}',1);
      insert into silver_products values (1,'checked');
      insert into raw_products values (1,1,false);
      insert into prices values (1,1,55),(2,1,53);
      insert into price_stores values (1,1,'2026-12-13','2026-12-13'),(2,1,'2026-12-14','2026-12-14');
      create temp table app_users(id uuid primary key,push_token text,push_locale text);
      create temp table shopping_lists(id uuid, user_id uuid,items jsonb);
      create temp table chains(id uuid primary key,name text,enabled boolean);
      create temp table gold_products(id uuid,status text,canonical_name text,canonical_name_en text);
      create temp table gold_chain_prices(day date,gold_product_id uuid,chain_id uuid,price float8,regular float8,second_class boolean default false,short_dated boolean default false, reduced boolean default false);
      create temp table unconfirmed_prices(day date,gold_product_id uuid,chain_id uuid);
      create temp table user_product_stats(user_id uuid,gold_product_id uuid,notify boolean,muted boolean);
      create temp table receipts(user_id uuid,chain_id uuid,saved boolean);
      create temp table push_notifications(id uuid default gen_random_uuid(),user_id uuid,day date,title text,body text,items jsonb,url text,locale text,status text,expo_ticket_id text,error text,created_at timestamptz,sent_at timestamptz,unique(user_id,day));
      insert into app_users values ('${id}','test','en');
      insert into chains values ('${id}','A',true), ('${other}','B',true);
      insert into gold_products values ('${id}','released','Milk',null);
      insert into user_product_stats values ('${id}','${id}',true,false);
      insert into shopping_lists values ('${id}','${id}','[{"id":"${id}","qty":3,"checked":true}]');
      insert into gold_chain_prices(day,gold_product_id,chain_id,price) values
        ('2026-12-07','${id}','${id}',60), ('2026-12-14','${id}','${id}',50),
        ('2026-12-14','${id}','${other}',45), ('2026-12-13','${id}','${id}',50);
    `);
      await pg.unsafe(await readFile('drizzle/0103_savings.sql', 'utf8'));
      await pg.unsafe(await readFile('drizzle/0104_availability_alerts.sql', 'utf8'));
      const controller = new SavingsController(db);
      await expect(controller.subscribe({ ...user, sub: other }, id, { weekly: true })).rejects.toThrow();
      await controller.subscribe(user, id, { weekly: true });
      await controller.save(user, id, { target: 50, chain: id, weekly: true });
      expect((await controller.rules(user)).rules).toHaveLength(1);
      expect(await basketPrices(db, day, { userId: other, listId: id })).toEqual([]);
      expect(await basketPrices(db, day)).toMatchObject([{ current: 135, previous: 180 }]);
      const sender = new PushSenderService(new ConfigService({ PUSH_ENABLED: 'true', PUSH_DRY_RUN: 'true' }), db);
      await sender.sendDaily(day);
      expect(await sender.sendDaily(day)).toMatchObject({ skipped: 1 });
      const [push] = await pg`select * from push_notifications`;
      expect(push.status).toBe('dry_run');
      expect(push.body).toContain('45 MKD');
      expect(push.items).toMatchObject([{ price: 50, previousPrice: 60 }]);
      await pg`insert into unconfirmed_prices values ('2026-12-07',${id},${id})`;
      expect(await basketPrices(db, day)).toMatchObject([{ previous: null, prior_missing: 1 }]);
      expect(await sender.sendDaily(day)).toMatchObject({ users: 0 });
      await controller.save(user, id, { target: 50, chain: id, weekly: false });
      expect(await sender.sendDaily(day)).toMatchObject({ users: 0 });
      await controller.save(user, id, { target: 0, chain: null, weekly: false });
      expect(await sender.sendDaily(day)).toMatchObject({ users: 1 });
      expect(await controller.stores(id)).toHaveLength(1);
      await expect(
        controller.save(user, id, { target: 53, chain: other, store: id, weekly: false }),
      ).rejects.toThrow();
      await controller.save(user, id, { target: 53, chain: id, store: id, weekly: false });
      await pg`delete from push_notifications`;
      await sender.sendDaily(day);
      const [branch] = await pg`select items from push_notifications`;
      expect(branch.items).toMatchObject([{ price: 53, previousPrice: 55 }]);
      await pg`update chains set name='Stokomak' where id=${id}`;
      await pg`update stores set name='Kisela Voda', address='Kisela Voda' where id=${id}`;
      await pg`insert into stores(id,chain_id,store_no,name) values (${other},${id},2,'Kisela Voda 2')`;
      await pg`update stores set town=case when id=${id} then ' Ohrid ' else 'Bitola' end`;
      expect((await controller.rules(user)).chains).toContainEqual({ id, name: 'Stokomak', towns: { Ohrid: 1, Bitola: 1 } });
      expect(await controller.stores(id)).toContainEqual(expect.objectContaining({ id, town: 'Ohrid' }));
      await pg.unsafe((await readFile('drizzle/0109_user_settings.sql', 'utf8')).replace('CREATE TABLE', 'CREATE TEMP TABLE'));
      await pg.unsafe(await readFile('drizzle/0113_shop_prefs.sql', 'utf8'));
      const settings = new UserSettingsController(db);
      expect(await settings.get(user)).toEqual({ town: null, favoriteChainIds: [], shop: {} });
      await settings.update(user, { town: 'Ohrid' });
      expect(await settings.update(user, { favoriteChainIds: [id] })).toEqual({ town: 'Ohrid', favoriteChainIds: [id], shop: {} });
      expect(await settings.get({ ...user, sub: other })).toEqual({ town: null, favoriteChainIds: [], shop: {} });
      await expect(settings.update(user, { town: 'Unknown' })).rejects.toThrow();
      // repeats collapse and unknown or disabled chains are dropped instead of refusing the save
      const gone = '33333333-3333-4333-8333-333333333333';
      expect(await settings.update(user, { favoriteChainIds: [id, gone, id] })).toEqual({ town: 'Ohrid', favoriteChainIds: [id], shop: {} });
      expect(await settings.update(user, { favoriteChainIds: [other, id] })).toEqual({ town: 'Ohrid', favoriteChainIds: [other, id], shop: {} });
      await pg`update chains set enabled=false where id=${other}`;
      expect(await settings.get(user)).toEqual({ town: 'Ohrid', favoriteChainIds: [id], shop: {} });
      expect(await settings.update(user, { town: 'Ohrid' })).toEqual({ town: 'Ohrid', favoriteChainIds: [id], shop: {} });
      await pg`update chains set enabled=true where id=${other}`;
      await settings.update(user, { favoriteChainIds: [id] });
      expect(await settings.update(user, { town: null })).toEqual({ town: null, favoriteChainIds: [id], shop: {} });
      expect(await settings.update(user, { favoriteChainIds: [] })).toEqual({ town: null, favoriteChainIds: [], shop: {} });
      // shop preferences are replaced whole and leave town and favourites alone
      const shop = { place: { lat: 41.99, lng: 21.43, label: 'Karpoš' }, maxKm: 3 as const, excludedChainIds: [id], preference: 'cheapest' as const };
      expect(await settings.update(user, { shop })).toEqual({ town: null, favoriteChainIds: [], shop });
      expect(await settings.update(user, { town: 'Ohrid' })).toEqual({ town: 'Ohrid', favoriteChainIds: [], shop });
      expect(await settings.update(user, { shop: {} })).toEqual({ town: 'Ohrid', favoriteChainIds: [], shop: {} });
      await pg`insert into store_days values (1,'2026-12-13'),(1,${day}),(2,'2026-12-12'),(2,${day})`;
      await pg`insert into price_stores values (2,2,${day},${day})`;
      const watch = (stores: string[], chain = id) =>
        controller.save(user, id, {
          target: 0,
          chain: null,
          weekly: false,
          availability: { chain, stores, only: true },
        });
      await expect(watch([id], other)).rejects.toThrow();
      await watch([id]);
      expect(await sender.sendDaily(day)).toMatchObject({ users: 0 });
      await watch([id, other]);
      await pg`delete from push_notifications`;
      await sender.sendDaily(day);
      const [second] = await pg`select * from push_notifications`;
      expect(second.body).toBe('Stokomak, Kisela Voda 2 · Available');
      expect(second.items).toMatchObject([{ kind: 'available', storeIds: [other] }]);
      await pg`insert into price_stores values (1,2,'2026-12-12','2026-12-12')`;
      expect(await sender.sendDaily(day)).toMatchObject({ users: 0 });
      await pg`delete from price_stores where price_id=1`;
      await pg`delete from push_notifications`;
      await sender.sendDaily(day);
      const [both] = await pg`select * from push_notifications`;
      expect(both.body).toBe('Stokomak, Kisela Voda, Kisela Voda 2 · Available');
      await pg`update price_stores set price_id=1 where store_no=2`;
      await pg`delete from push_notifications`;
      await sender.sendDaily(day);
      const [different] = await pg`select title,body from push_notifications`;
      expect(different.title).toBe('Milk · from 53 den');
      expect(different.body).toBe('Stokomak · Available\n53 den  •  Kisela Voda\n55 den  •  Kisela Voda 2');
      await watch([]);
      await pg`insert into chain_day_stores values (${id},'2026-12-13',2),(${id},${day},2)`;
      expect(await sender.sendDaily(day)).toMatchObject({ users: 0 });
      await pg`delete from gold_chain_prices where day='2026-12-13'`;
      expect(await sender.sendDaily(day)).toMatchObject({ users: 1 });
      // A web-only account needs no Expo token.
      await pg.unsafe(
        (await readFile('drizzle/0105_web_notifications.sql', 'utf8')).replaceAll(
          'CREATE TABLE',
          'CREATE TEMP TABLE',
        ),
      );
      await pg`update app_users set push_token=null`;
      const web = new PushSenderService(
        new ConfigService({ WEB_NOTIFICATIONS_ENABLED: 'true', PUSH_DRY_RUN: 'true' }),
        db,
      );
      await web.sendDaily(day);
      expect(await pg`select kind,target from web_notifications`).toMatchObject([
        { kind: 'available', target: '/products/' + id },
      ]);
      await pg`update user_product_stats set notify=false`;
      expect(await sender.sendDaily(day)).toMatchObject({ users: 0 });
    } finally {
      await pg`rollback`;
      await pg.end();
    }
  },
  60000,
);
