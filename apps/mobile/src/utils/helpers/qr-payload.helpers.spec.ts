import { describe, expect, it } from 'vitest';

import {
  bytesToBase64,
  isFiscalReceiptQr,
  qrPayloadToBase64,
  qrStringToBytes,
} from './qr-payload.helpers';

describe('bytesToBase64', () => {
  it('matches Node’s base64 for every padding length', () => {
    for (const input of ['', 'A', 'AB', 'ABC', 'ABCD', 'AC123456789AC123456789AC42']) {
      const bytes = new TextEncoder().encode(input);
      expect(bytesToBase64(bytes)).toBe(Buffer.from(bytes).toString('base64'));
    }
  });

  it('handles high bytes', () => {
    const bytes = Uint8Array.from([0x00, 0x7f, 0x80, 0xfe, 0xff]);
    expect(bytesToBase64(bytes)).toBe(Buffer.from(bytes).toString('base64'));
  });
});

describe('qrStringToBytes', () => {
  it('round-trips a latin1-decoded payload to the exact original bytes', () => {
    const original = Buffer.concat([
      Buffer.from('AC123456789AC123456789AC42', 'ascii'),
      Buffer.from([0xa0, 0xe9, 0xff, 0x01]),
    ]);
    const scannerString = original.toString('latin1');
    expect(Buffer.from(qrStringToBytes(scannerString))).toEqual(original);
  });

  it('keeps the ASCII prefix intact when trailing bytes were lost to a UTF-8 decode', () => {
    const original = Buffer.concat([
      Buffer.from('AC123456789AC123456789AC42', 'ascii'),
      Buffer.from([0xff, 0xfe]),
    ]);
    const lossy = original.toString('utf8'); // trailing bytes -> U+FFFD
    const bytes = Buffer.from(qrStringToBytes(lossy));
    expect(bytes.subarray(0, 26).toString('ascii')).toBe('AC123456789AC123456789AC42');
  });
});

describe('qrPayloadToBase64', () => {
  it('produces what the server decodes back to the same prefix', () => {
    const base64 = qrPayloadToBase64('AC123456789AC123456789AC42ÿ');
    const decoded = Buffer.from(base64, 'base64').toString('latin1');
    expect(decoded).toBe('AC123456789AC123456789AC42ÿ');
  });
});

describe('qrPayloadToBase64 with the receipt number lost', () => {
  const PREFIX = 'AC455113911AC455113911AC00266360';
  const sent = (data: string) => Buffer.from(qrPayloadToBase64(data), 'base64');

  it('keeps what a UTF-8 decode left, for the server to check the printed number with', () => {
    // KAM 0172115: 53 a0 02 00
    const scanned = Buffer.concat([Buffer.from(PREFIX), Buffer.from([0x53, 0xa0, 0x02, 0x00])]).toString('utf8');
    expect(sent(scanned)).toEqual(Buffer.concat([Buffer.from(PREFIX), Buffer.from([0x53, 0xef, 0xbf, 0xbd, 0x02, 0x00])]));
  });

  it('sends only the prefix when the bytes were decoded some other way', () => {
    expect(sent(`${PREFIX}S\uFF60\u0002`).toString('latin1')).toBe(PREFIX);
  });
});

describe('isFiscalReceiptQr', () => {
  it('accepts the documented shape and rejects other QR codes', () => {
    expect(isFiscalReceiptQr('AC123456789AC123456789AC42ÿ')).toBe(true);
    expect(isFiscalReceiptQr('https://example.com')).toBe(false);
    expect(isFiscalReceiptQr('AC123')).toBe(false);
  });
});
