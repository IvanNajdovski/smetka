import { describe, expect, it } from 'vitest';

import { parseShopDraft } from './use-shop-session.helpers';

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
    expect(parseShopDraft({ listIds: [1], extras: [{ id: 2 }], qty: { a: 0, b: 120, c: 4, d: 0.3 }, budget: -5 })).toEqual({
      listIds: [],
      excluded: [],
      extras: [],
      qty: { c: 4, d: 0.3 },
      budget: null,
    });
  });
});
