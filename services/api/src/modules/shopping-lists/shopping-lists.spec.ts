import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { expect, it } from 'vitest';
import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { ShoppingListsService } from './shopping-lists.service.js';

const U = '11111111-1111-4111-8111-111111111111';
const LIST = '22222222-2222-4222-8222-222222222222';
const TRIP = '33333333-3333-4333-8333-333333333333';
const MILK = '44444444-4444-4444-8444-444444444444';
const BREAD = '55555555-5555-4555-8555-555555555555';

// docs/shopping-flow.md section 5: finish, Undo and the 24-hour expiry.
// Run against an isolated test cluster, in a throwaway schema dropped at the end.
const SCHEMA = `lists_test_${process.pid}`;
it.skipIf(!process.env.SAVINGS_TEST_SOCKET)('finishes, undoes and expires a trip', async () => {
  const pg = postgres({ host: process.env.SAVINGS_TEST_SOCKET, database: 'postgres', max: 1 });
  const db = drizzle(pg) as TDrizzleDB;
  const service = new ShoppingListsService(db);
  const line = (id: string, checked: boolean) => ({ id, qty: 1, checked, name: id, addedAt: 1 });
  const snapshot = (l: { id: string; items: { id: string; qty: number; checked: boolean; addedAt: number }[] }) => ({
    id: l.id,
    lines: l.items.map(({ id, qty, checked, addedAt }) => ({ id, qty, checked, addedAt })),
  });
  const reset = async (tripAge: string) => {
    await pg.unsafe(`
      delete from shopping_lists;
      insert into shopping_lists(id,user_id,name,items) values
        ('${LIST}','${U}','Week','${JSON.stringify([line(MILK, false), line(BREAD, false)])}');
      insert into shopping_lists(id,user_id,name,items,trip_sources,updated_at) values
        ('${TRIP}','${U}','Shopping','${JSON.stringify([line(MILK, true), line(BREAD, false)])}',
         '${JSON.stringify([{ id: LIST, name: 'Week', lines: [{ id: MILK, qty: 1, addedAt: 1 }, { id: BREAD, qty: 1, addedAt: 1 }] }])}',
         now() - interval '${tripAge}');`);
  };
  const byId = async () => new Map((await service.list(U)).map((l) => [l.id, l]));
  try {
    await pg.unsafe(`
      create schema ${SCHEMA};
      set search_path = ${SCHEMA};
      create table shopping_lists(id uuid primary key default gen_random_uuid(), icon varchar(32), accent varchar(7), budget int,
        pinned boolean not null default false, archived boolean not null default false, trip_sources jsonb,
        for_kids boolean not null default false, preferred_chain_id uuid, weekly_savings boolean not null default false,
        user_id uuid not null, name varchar(60) not null, items jsonb not null default '[]', share_token varchar(32),
        created_at timestamptz not null default now(), updated_at timestamptz not null default now());
      create function resolve_list_items(jsonb) returns jsonb language sql as 'select $1';`);

    // finish: the trip ends with its ticks, the list stays exactly as it was
    await reset('1 hour');
    let lists = await byId();
    await service.organize(U, { mode: 'finish', sources: [snapshot(lists.get(TRIP)!)] });
    lists = await byId();
    expect(lists.get(TRIP)!.archived).toBe(true);
    expect(lists.get(TRIP)!.items.map((i) => [i.id, i.checked])).toEqual([[MILK, true], [BREAD, false]]);
    const week = lists.get(LIST)!;
    expect(week.items).toEqual([line(MILK, false), line(BREAD, false)]);

    // Undo: the trip is active again (an older app also sends `ticked`)
    await service.organize(U, { mode: 'reopen', sources: [snapshot(lists.get(TRIP)!)], ticked: { [LIST]: [MILK] } });
    lists = await byId();
    expect(lists.get(TRIP)!.archived).toBe(false);
    expect(lists.get(TRIP)!.items.find((i) => i.id === MILK)!.checked).toBe(true);
    expect(lists.get(LIST)).toEqual(week);
    // finishing twice is refused, so there is never a second history entry
    await service.organize(U, { mode: 'finish', sources: [snapshot(lists.get(TRIP)!)] });
    await expect(service.organize(U, { mode: 'finish', sources: [snapshot((await byId()).get(TRIP)!)] })).rejects.toThrow(
      'Not an active trip',
    );

    // kilograms of a product sold by weight add up without a float tail
    await pg.unsafe(`delete from shopping_lists;
      insert into shopping_lists(id,user_id,name,items) values
        ('${LIST}','${U}','A','${JSON.stringify([{ ...line(MILK, false), qty: 0.1 }])}'),
        ('${TRIP}','${U}','B','${JSON.stringify([{ ...line(MILK, false), qty: 0.2 }])}');`);
    lists = await byId();
    const [weighed] = await service.organize(U, {
      mode: 'trip',
      name: 'Shopping',
      sources: [snapshot(lists.get(LIST)!), snapshot(lists.get(TRIP)!)],
    });
    expect(weighed.items.map((i) => i.qty)).toEqual([0.3]);

    // (the eggs' tick was saved before lists lost theirs: they shop like the rest)
    // relist: a trip under way drops a list (its share of a line only) and picks it back
    const OTHER = '66666666-6666-4666-8666-666666666666';
    const EGGS = '77777777-7777-4777-8777-777777777777';
    const SALT = '88888888-8888-4888-8888-888888888888';
    await pg.unsafe(`delete from shopping_lists;
      insert into shopping_lists(id,user_id,name,items) values
        ('${LIST}','${U}','Week','${JSON.stringify([line(MILK, false), line(BREAD, false)])}'),
        ('${OTHER}','${U}','Party','${JSON.stringify([{ ...line(MILK, false), qty: 2 }, line(EGGS, true)])}');`);
    lists = await byId();
    const [started] = await service.organize(U, {
      mode: 'trip',
      name: 'Shopping',
      sources: [snapshot(lists.get(LIST)!), snapshot(lists.get(OTHER)!)],
      extras: [line(SALT, false)],
    });
    const ticked = await service.update(U, started.id, { items: started.items.map((i) => ({ ...i, checked: i.id !== EGGS })) });
    const shown = (l: typeof started) => l.items.map((i) => [i.id, i.qty, i.checked]);
    const relist = async (trip: typeof started, listIds: string[]) =>
      (await service.organize(U, { mode: 'relist', sources: [snapshot(trip)], listIds }))[0];
    const dropped = await relist(ticked, [LIST]);
    expect(dropped.id).toBe(started.id);
    expect(shown(dropped)).toEqual([[MILK, 1, true], [BREAD, 1, true], [SALT, 1, true]]);
    expect(dropped.tripSources!.map((s) => s.id)).toEqual([LIST]);
    const back = await relist(dropped, [LIST, OTHER]);
    expect(shown(back)).toEqual([[MILK, 3, false], [BREAD, 1, true], [SALT, 1, true], [EGGS, 1, false]]);
    // no list left: what was added by hand stays; the lists were never touched
    const none = await relist(back, []);
    expect(shown(none)).toEqual([[SALT, 1, true]]);
    expect(none.tripSources).toEqual([]);
    expect((await byId()).get(OTHER)!.items).toEqual(lists.get(OTHER)!.items);
    // a stale trip, a plain list as the trip and a trip as a list are refused
    await expect(relist(back, [LIST])).rejects.toThrow('List changed');
    await expect(relist(lists.get(LIST)!, [OTHER])).rejects.toThrow('Not an active trip');
    await expect(relist(none, [none.id])).rejects.toThrow('Use original lists');

    // 23 hours: still active; 25 hours: finished on load, dated 24 h after the last edit
    await reset('23 hours');
    expect((await byId()).get(TRIP)!.archived).toBe(false);
    await reset('25 hours');
    const before = Date.now();
    lists = await byId();
    const trip = lists.get(TRIP)!;
    expect(trip.archived).toBe(true);
    expect(lists.get(LIST)!.items).toEqual([line(MILK, false), line(BREAD, false)]);
    const dated = new Date(trip.updatedAt).getTime();
    expect(before - dated).toBeGreaterThan(50 * 60 * 1000);
    expect(before - dated).toBeLessThan(70 * 60 * 1000);
    // loading again changes nothing
    expect((await byId()).get(TRIP)!.updatedAt).toBe(trip.updatedAt);
  } finally {
    await pg.unsafe(`drop schema if exists ${SCHEMA} cascade`);
    await pg.end();
  }
});
