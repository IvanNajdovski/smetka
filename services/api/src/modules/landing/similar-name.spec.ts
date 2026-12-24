import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { similarName } from './similar-name.helpers.js';

// The expression on a real Postgres (SAVINGS_TEST_SOCKET, see the root CLAUDE.md)
describe.skipIf(!process.env.SAVINGS_TEST_SOCKET)('similarName in Postgres', () => {
  let pg: ReturnType<typeof postgres>;
  beforeAll(() => {
    pg = postgres({ host: process.env.SAVINGS_TEST_SOCKET, database: 'postgres', max: 1, onnotice: () => undefined });
  });
  afterAll(() => pg.end());

  it.each([
    ['НЕСКАФЕ Класик Кеса 150г', 'Нескафе', 'класик'],
    ['НЕСКАФЕ Класик 250г', 'Нескафе', 'класик'],
    // a fat percentage is the product, its size isn't
    ['БИТОЛСКО Јогурт 2.8% 1.45кг', 'Битолско', 'јогурт 2.8%'],
    ['БИТОЛСКО Јогурт 2.8% 500мл', 'Битолско', 'јогурт 2.8%'],
    ['ЛАКАЛУТ Паста За Заби Флора 2x75мл', 'Лакалут', 'паста за заби флора'],
    ['БУШМИЛС 16 Години 0.7л', 'Бушмилс', '16 години'],
    ['МАЛЕНА Гел Лак За Нокти А14', 'Малена', 'гел лак за нокти а14'],
    ['Јаболко Ајдаред 1кг', null, 'јаболко ајдаред'],
  ])('%s', async (name, brand, expected) => {
    const [row] = await drizzle(pg).execute<{ kin: string }>(
      sql`select ${similarName(sql`${name}::text`, sql`${brand}::text`)} as kin`,
    );
    expect(row.kin).toBe(expected);
  });
});
