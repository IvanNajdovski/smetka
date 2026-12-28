import { PushItemKindEnum } from '@smetka/shared-types';
import { describe, expect, it } from 'vitest';

import { composePush, pickPushItems } from './push.helpers.js';
import type { IPushCandidate } from './push.helpers.js';

const candidate = (over: Partial<IPushCandidate>): IPushCandidate => ({
  userId: 'u1',
  kind: PushItemKindEnum.Promotion,
  goldProductId: 'g1',
  name: 'Краставица',
  nameEn: 'Cucumber',
  chainId: 'c1',
  chainName: 'Kipper',
  price: 65,
  regularPrice: 79,
  ...over,
});

describe('pickPushItems', () => {
  it('keeps one entry per product, its deepest cut, deepest first', () => {
    const picked = pickPushItems([
      candidate({ goldProductId: 'a', price: 90, regularPrice: 100 }), // 10%
      candidate({ goldProductId: 'a', chainId: 'c2', price: 70, regularPrice: 100 }), // 30%
      candidate({ goldProductId: 'b', kind: PushItemKindEnum.Cheaper, price: 80, previousPrice: 100, regularPrice: null }), // 20%
    ]);
    expect(picked.map((c) => [c.goldProductId, c.chainId])).toEqual([
      ['a', 'c2'],
      ['b', 'c1'],
    ]);
  });

  it("prefers a followed product's own news over its list promotion", () => {
    const picked = pickPushItems([
      candidate({ kind: PushItemKindEnum.ListPromotion, price: 50, regularPrice: 100 }),
      candidate({ kind: PushItemKindEnum.Cheaper, price: 95, previousPrice: 100, regularPrice: null }),
    ]);
    expect(picked.map((c) => c.kind)).toEqual([PushItemKindEnum.Cheaper]);
  });
});

describe('composePush', () => {
  it('names one product and opens it', () => {
    expect(composePush([candidate({})], 'mk')).toMatchObject({
      title: 'Поевтино денес за вас',
      body: 'Краставица 65 ден (−18%) во Kipper',
      url: '/products/g1',
    });
  });

  it('counts the rest, in the user language, and opens My products', () => {
    const push = composePush(
      [
        candidate({ kind: PushItemKindEnum.Cheaper, price: 59.6, previousPrice: 70, regularPrice: null }),
        candidate({ goldProductId: 'g2', kind: PushItemKindEnum.ListPromotion }),
        candidate({ goldProductId: 'g3' }),
      ],
      'en',
    );
    expect(push.body).toBe('Cucumber now 60 den at Kipper and 2 more');
    expect(push.url).toBe('/followed');
    expect(push.items[0]).toEqual({ goldProductId: 'g1', chainId: 'c1', kind: 'cheaper', price: 59.6, previousPrice: 70 });
  });

  it('opens the list when every product is from the list; Albanian uses the English name', () => {
    const push = composePush(
      [
        candidate({ kind: PushItemKindEnum.ListPromotion }),
        candidate({ goldProductId: 'g2', kind: PushItemKindEnum.ListPromotion }),
      ],
      'sq',
    );
    expect(push).toMatchObject({ body: 'Cucumber 65 den (−18%) te Kipper dhe 1 tjetër', url: '/list' });
  });
});

it('includes a localized chain price without inventing a branch', () => {
  const item = candidate({ kind: PushItemKindEnum.Available, price: 199.5 });
  expect(composePush([item], 'mk')).toMatchObject({
    title: 'Краставица · 199,5 ден',
    body: 'Kipper · Достапно',
  });
});

it('puts the product and store price first in a branch alert', () => {
  const item = candidate({
    kind: PushItemKindEnum.Available,
    name: 'МАРЛЕНКА Бомбици Со Мед 235гр',
    chainName: 'Stokomak',
    price: 199,
    branches: [{ id: '2', label: 'КИСЕЛА ВОДА 2', price: 199 }],
  });
  expect(composePush([item], 'mk')).toMatchObject({
    title: item.name + ' · 199 ден',
    body: 'Stokomak, Кисела Вода 2 · Достапно',
    url: '/products/g1',
  });
});
