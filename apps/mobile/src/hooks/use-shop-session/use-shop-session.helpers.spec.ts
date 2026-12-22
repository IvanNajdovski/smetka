import { describe, expect, it } from 'vitest';

import { clampQty, parseShopDraft } from './use-shop-session.helpers';

describe('parseShopDraft', () => {
  it('keeps a well-formed draft', () => {
    const draft = {
      listIds: ['a'],
      excluded: ['x'],
      extras: [{ id: 'p', name: 'Млеко', qty: 2, checked: false, addedAt: 1 }],
      qty: { y: 3 },
      budget: 1500,
    };
    expect(parseShopDraft(draft)).toEqual(draft);
  });

  it('drops broken parts and reads nothing as no draft', () => {
    expect(parseShopDraft(null)).toBeUndefined();
    expect(parseShopDraft('x')).toBeUndefined();
    expect(parseShopDraft({ listIds: [1], extras: [{ id: 2 }], qty: { a: 0, b: 120, c: 4 }, budget: -5 })).toEqual({
      listIds: [],
      excluded: [],
      extras: [],
      qty: { c: 4 },
      budget: null,
    });
  });
});

describe('clampQty', () => {
  it('stays within 1-99, whole', () => {
    expect(clampQty(0)).toBe(1);
    expect(clampQty(2.6)).toBe(3);
    expect(clampQty(150)).toBe(99);
  });
});
