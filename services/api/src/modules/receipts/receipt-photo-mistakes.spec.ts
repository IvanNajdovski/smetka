import { describe, expect, it } from 'vitest';

import { abbrevLeftover, abbrevTokens, withKnownBrand } from './receipt-abbrev-match.helpers.js';
import { plausibleReceiptDate } from './receipt-ocr-repair.helpers.js';

// what the photo readers made of real receipts, 2026-12-25
describe('withKnownBrand', () => {
  const brands = ['ПРОФИСИМО', 'ДЕНКМИТ', 'БЕБИЛОВЕ', 'МИВОЛИС', 'БАЛЕА'];

  it.each(['ПРОИСИМО', 'ПРООКСИМО'])('reads %s as ПРОФИСИМО, and the gloves pass', (read) => {
    const name = withKnownBrand(`${read} РАК.БЕЗ ЛАТ.СРЕ.ЦР.60П`, brands);
    expect(name).toBe('ПРОФИСИМО РАК.БЕЗ ЛАТ.СРЕ.ЦР.60П');
    expect(abbrevLeftover(abbrevTokens(name!), abbrevTokens('ПРОФИСИМО РАКАВИЦИ БЕЗ ЛАТЕКС СРЕДНИ ЦРНИ 60 ПАРЧИЊА'))).toBeDefined();
  });

  it('leaves a right brand, a short word and an unknown one alone', () => {
    expect(withKnownBrand('ДЕНКМИТ ГЕЛ', brands)).toBeUndefined();
    expect(withKnownBrand('БАЛЕЛ КРЕМА', brands)).toBeUndefined();
    expect(withKnownBrand('ТОАЛЕТНА ХАРТИЈА', brands)).toBeUndefined();
  });
});

describe('abbrevLeftover', () => {
  it('takes "БХА & АХА" printed as one word over another mask', () => {
    const left = (listing: string) => abbrevLeftover(abbrevTokens('БАЛЕА МАСКА МАРАМИЦА БХАЗАХА 1П'), abbrevTokens(listing));
    expect(left('БАЛЕА МАСКА МАРАМИЦА БХА & АХА 1 ПАРЧЕ')).toBeLessThan(left('БАЛЕА МАСКА МАРАМИЦА СЕЛФКЕР 1П')!);
  });
});

describe('plausibleReceiptDate, year misread', () => {
  const now = new Date('2026-12-25T20:00:00Z');

  it('takes the last weeks over the same days a year ago', () => {
    expect(plausibleReceiptDate({ dd: '19', mm: '12', yyyy: '2025' }, now)).toEqual({ day: 19, month: 12, year: 2026 });
    expect(plausibleReceiptDate({ dd: '30', mm: '12', yyyy: '2025' }, new Date('2027-01-03T10:00:00Z'))).toEqual({ day: 30, month: 12, year: 2026 });
  });

  it('keeps an older receipt', () => {
    expect(plausibleReceiptDate({ dd: '16', mm: '10', yyyy: '2025' }, now)).toEqual({ day: 16, month: 10, year: 2025 });
    expect(plausibleReceiptDate({ dd: '28', mm: '12', yyyy: '2025' }, new Date('2026-01-03T10:00:00Z'))).toEqual({ day: 28, month: 12, year: 2025 });
  });
});
