import { describe, expect, it } from 'vitest';

import { VatClassEnum } from '@smetka/shared-types';

import { parseQrPayload, parseReceiptBody } from './receipt-parser.helpers.js';

describe('parseReceiptBody', () => {
  it('parses the documented item-line pair', () => {
    const result = parseReceiptBody([
      'J6301170                 1 x 79,00',
      'SAPUN ZA PRAVEWE BAL        79,00 A',
    ]);
    expect(result.lines).toEqual([
      {
        chainSku: 'J6301170',
        rawString: 'SAPUN ZA PRAVEWE BAL',
        qty: 1,
        unitPrice: 79,
        lineTotal: 79,
        vatClass: VatClassEnum.Standard,
      },
    ]);
  });

  it('extracts the footer total and date', () => {
    const result = parseReceiptBody([
      'J6301170                 1 x 79,00',
      'SAPUN ZA PRAVEWE BAL        79,00 A',
      'ВКУПЕН ПРОМЕТ 79,00',
      'ДАТУМ 28-08-2026 14:35:02',
    ]);
    expect(result.total).toBe(79);
    expect(result.purchasedAt?.toISOString().slice(0, 10)).toBe('2026-08-28');
  });

  it('skips an unrecognized line pair rather than aborting the whole parse', () => {
    const result = parseReceiptBody([
      'not a valid item line at all',
      'J6301170                 1 x 79,00',
      'SAPUN ZA PRAVEWE BAL        79,00 A',
    ]);
    expect(result.lines).toHaveLength(1);
  });
});

describe('parseQrPayload', () => {
  it('extracts device serial and receipt number', () => {
    const payload = 'AC123456789AC123456789AC00042';
    const result = parseQrPayload(Buffer.from(payload, 'latin1'));
    expect(result).toEqual({ deviceSerial: 'AC123456789', receiptNumber: '00042' });
  });

  it('tolerates trailing non-UTF8 bytes after the printable prefix', () => {
    const printable = Buffer.from('AC123456789AC123456789AC00042', 'latin1');
    const withJunk = Buffer.concat([printable, Buffer.from([0xff, 0xfe, 0x00])]);
    const result = parseQrPayload(withJunk);
    expect(result.receiptNumber).toBe('00042');
  });

  it('throws on a payload that does not match the expected shape', () => {
    expect(() => parseQrPayload(Buffer.from('not a receipt', 'latin1'))).toThrow();
  });
});
