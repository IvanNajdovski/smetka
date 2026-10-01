import { describe, expect, it } from 'vitest';

import { formatDate, formatDenars, formatMonth, formatQty } from './format.helpers';

describe('formatDenars', () => {
  it('uses the Macedonian number format', () => {
    expect(formatDenars(79)).toBe('79,00 ден.');
    expect(formatDenars(1234.5)).toBe('1.234,50 ден.');
    expect(formatDenars(1234567.891)).toBe('1.234.567,89 ден.');
    expect(formatDenars(-5)).toBe('-5,00 ден.');
  });
});

describe('formatDate', () => {
  it('formats as dd.mm.yyyy', () => {
    expect(formatDate(new Date(2026, 7, 28, 14, 35).toISOString())).toBe('28.08.2026');
  });
});

describe('formatMonth', () => {
  it('names the month', () => {
    expect(formatMonth('2026-09')).toBe('September 2026');
    expect(formatMonth('garbage')).toBe('garbage');
  });
});

describe('formatQty', () => {
  it('drops trailing zeros and uses a decimal comma', () => {
    expect(formatQty(1)).toBe('1');
    expect(formatQty(0.75)).toBe('0,75');
    expect(formatQty(2.5)).toBe('2,5');
  });
});
