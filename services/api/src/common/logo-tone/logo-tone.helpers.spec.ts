import { describe, expect, it } from 'vitest';

import { markLogoTones } from './logo-tone.helpers.js';

describe('markLogoTones', () => {
  it('marks every object whose logoUrl is flagged, at any depth', () => {
    const body = {
      slides: [{ chain: { logoUrl: '/a.svg' }, brands: [{ logoUrl: '/b.webp' }, { logoUrl: '/c.webp' }] }],
      brand: { logoUrl: '/c.webp' },
    };
    markLogoTones(body, new Set(['/a.svg', '/c.webp']));
    expect(body.slides[0].chain).toEqual({ logoUrl: '/a.svg', logoOnDark: true });
    expect(body.slides[0].brands).toEqual([{ logoUrl: '/b.webp' }, { logoUrl: '/c.webp', logoOnDark: true }]);
    expect(body.brand).toEqual({ logoUrl: '/c.webp', logoOnDark: true });
  });

  it('leaves dates, nulls and primitives alone', () => {
    const at = new Date(0);
    const body = { at, logoUrl: null, n: 1, list: [null, 'x'] };
    expect(markLogoTones(body, new Set(['x']))).toEqual({ at, logoUrl: null, n: 1, list: [null, 'x'] });
  });
});
