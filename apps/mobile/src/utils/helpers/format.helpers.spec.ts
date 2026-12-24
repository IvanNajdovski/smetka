import { describe, expect, it } from 'vitest';

import { formatDate, formatDenars, formatLongDay, formatMonth, formatMonthNumber, formatPercent, formatQty, formatShortMonth, formatSize, monthOf, receiptPlace } from './format.helpers';

describe('formatDenars', () => {
  it('matches apps/web: whole denars without decimals, mk/sq decimal comma, en decimal point', () => {
    expect(formatDenars(79)).toBe('79 ден');
    expect(formatDenars(1234.5)).toBe('1.234,5 ден');
    expect(formatDenars(1234567.891)).toBe('1.234.567,89 ден');
    expect(formatDenars(-5)).toBe('-5 ден');
    expect(formatDenars(1234.5, 'en')).toBe('1,234.5 den');
    expect(formatDenars(1234.5, 'sq')).toBe('1.234,5 den');
  });
});

describe('receiptPlace', () => {
  it('keeps the chain when only the branch is unknown', () => {
    expect(receiptPlace({ chainName: 'КАМ', storeName: 'Аеродром' })).toBe('КАМ · Аеродром');
    expect(receiptPlace({ chainName: 'КАМ' })).toBe('КАМ');
    expect(receiptPlace({})).toBeUndefined();
  });
});

describe('monthOf', () => {
  it('gives the month formatMonth reads', () => {
    expect(monthOf(new Date(2026, 0, 31, 23, 30).toISOString())).toBe('2026-01');
  });
});

describe('formatDate', () => {
  it('formats as dd.mm.yyyy', () => {
    expect(formatDate(new Date(2026, 7, 28, 14, 35).toISOString())).toBe('28.08.2026');
  });
});

describe('formatLongDay', () => {
  it('prints a calendar day without its year, months lowercase except in English', () => {
    expect(formatLongDay('2027-01-06')).toBe('6 јануари');
    expect(formatLongDay('2027-01-06', 'en')).toBe('6 January');
    expect(formatLongDay('2027-01-06', 'sq')).toBe('6 janar');
    expect(formatLongDay('2028-02-29')).toBe('29 февруари');
    for (const bad of ['garbage', '2027-01', '2027-01-xx', '2027-01-00', '2027-02-29', '2027-13-01'])
      expect(formatLongDay(bad)).toBe(bad);
  });
});

describe('formatMonth', () => {
  it('names the month in the language', () => {
    expect(formatMonth('2026-09')).toBe('Септември 2026');
    expect(formatMonth('2026-09', 'en')).toBe('September 2026');
    expect(formatMonth('2026-11', 'sq')).toBe('Nëntor 2026');
    expect(formatMonth('garbage')).toBe('garbage');
  });
});

describe('formatShortMonth and formatPercent', () => {
  it('label the cost chart in the language', () => {
    expect(formatShortMonth('2026-12-21')).toBe('дек');
    expect(formatShortMonth('2026-02-02', 'sq')).toBe('shk');
    expect(formatPercent(3.24)).toBe('+3,2%');
    expect(formatPercent(-1.5, 'en')).toBe('-1.5%');
    expect(formatPercent(0)).toBe('0%');
  });
});

describe('formatQty', () => {
  it('drops trailing zeros and uses the language decimal mark', () => {
    expect(formatQty(1)).toBe('1');
    expect(formatQty(0.75)).toBe('0,75');
    expect(formatQty(2.5, 'en')).toBe('2.5');
  });
});

describe('formatSize', () => {
  it('matches apps/web: local units, kg/l from 1000, packs', () => {
    expect(formatSize({ value: 500, unit: 'g', packageSize: 1 })).toBe('500 г');
    expect(formatSize({ value: 1500, unit: 'ml', packageSize: 4 })).toBe('4 × 1,5 л');
    expect(formatSize({ value: 2, unit: 'count', packageSize: 1 }, 'en')).toBe('2 pcs');
    expect(formatSize({ value: 0, unit: 'g', packageSize: 1 })).toBeUndefined();
  });
});

describe('formatMonthNumber', () => {
  it('prints a best-before month as packs do', () => {
    expect(formatMonthNumber('2027-03')).toBe('03.2027');
  });
});
