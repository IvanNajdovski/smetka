import type { ConfigService } from '@nestjs/config';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ReceiptParseStatusEnum, ReceiptUploadErrorCodeEnum, VatClassEnum } from '@smetka/shared-types';

import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { ReceiptsService } from './receipts.service.js';

/**
 * Minimal stand-in for Drizzle's fluent query builder: every chained call
 * (from/where/leftJoin/orderBy/limit/...) returns the same builder, and
 * awaiting it resolves to the next queued result. Enough to test the
 * service's own logic (ownership checks, mapping, pagination, dedup) with
 * no Postgres; the SQL itself is checked against a real database instead
 * (see services/api/CLAUDE.md's Receipts section).
 */
function createFakeDb(results: unknown[][]) {
  const queue = [...results];
  const calls: { method: string; args: unknown[] }[] = [];

  const builder = (): unknown => {
    const target = {} as Record<string, unknown>;
    const proxy: unknown = new Proxy(target, {
      get(_, prop: string) {
        if (prop === 'then') {
          const next = queue.shift() ?? [];
          return (resolve: (v: unknown) => void) => resolve(next);
        }
        return (...args: unknown[]) => {
          calls.push({ method: prop, args });
          return proxy;
        };
      },
    });
    return proxy;
  };

  const db = {
    select: (...args: unknown[]) => {
      calls.push({ method: 'select', args });
      return builder();
    },
    selectDistinct: (...args: unknown[]) => {
      calls.push({ method: 'selectDistinct', args });
      return builder();
    },
    insert: (...args: unknown[]) => {
      calls.push({ method: 'insert', args });
      return builder();
    },
    update: (...args: unknown[]) => {
      calls.push({ method: 'update', args });
      return builder();
    },
    delete: (...args: unknown[]) => {
      calls.push({ method: 'delete', args });
      return builder();
    },
    transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(db),
    // raw SQL (worthToday): no rows, so no receipt is priced today
    execute: async (...args: unknown[]) => {
      calls.push({ method: 'execute', args });
      return [];
    },
  };

  return { db: db as unknown as TDrizzleDB, calls };
}

const USER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_USER_ID = '22222222-2222-4222-8222-222222222222';
const RECEIPT_ID = '33333333-3333-4333-8333-333333333333';

const receiptRow = (overrides: Record<string, unknown> = {}) => ({
  id: RECEIPT_ID,
  userId: USER_ID,
  storeId: null,
  deviceSerial: 'AC123456789',
  receiptNumber: '0000042',
  purchasedAt: new Date('2026-09-30T10:00:00.000Z'),
  total: '79.00',
  vatTotal: '12.05',
  parseStatus: ReceiptParseStatusEnum.Ok,
  createdAt: new Date('2026-09-30T10:05:00.000Z'),
  ...overrides,
});

const summaryRow = (overrides: Record<string, unknown> = {}) => ({
  ...receiptRow(),
  storeName: 'Vero 89',
  chainName: 'Vero',
  lineCount: 1,
  matchedCount: 1,
  ...overrides,
});

// 'AC123456789AC123456789AC00266360' + the receipt counter 42 (little-endian) and binary
const QR_BASE64 = Buffer.concat([
  Buffer.from('AC123456789AC123456789AC00266360', 'latin1'),
  Buffer.from([42, 0x00, 0x00, 0x00, 0xff, 0xfe]),
]).toString('base64');

const OK_LINES = [
  'J6301170                 1 x 79,00',
  'SAPUN ZA PRAVEWE BAL        79,00 A',
  'ВКУПЕН ПРОМЕТ 79,00',
  'ДАТУМ 30-09-2026 12:00:00',
];

describe('ReceiptsService.list', () => {
  it('maps numeric strings to numbers and reports hasMore from the extra row', async () => {
    const { db, calls } = createFakeDb([[summaryRow(), summaryRow({ id: 'second' })]]);
    const service = new ReceiptsService(db);

    const page = await service.list(USER_ID, { limit: 1, offset: 0 });

    expect(page.hasMore).toBe(true);
    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toEqual({
      id: RECEIPT_ID,
      userId: USER_ID,
      storeId: undefined,
      deviceSerial: 'AC123456789',
      receiptNumber: '0000042',
      purchasedAt: '2026-09-30T10:00:00.000Z',
      total: 79,
      vatTotal: 12.05,
      parseStatus: ReceiptParseStatusEnum.Ok,
      saved: true,
      storeName: 'Vero 89',
      chainName: 'Vero',
      lineCount: 1,
      matchedCount: 1,
    });
    // limit + 1 so the next page's existence is known without a count query
    expect(calls.find((c) => c.method === 'limit')?.args).toEqual([2]);
    expect(calls.find((c) => c.method === 'offset')?.args).toEqual([0]);
  });

  it('reports no further page when fewer rows than the limit come back', async () => {
    const { db } = createFakeDb([[summaryRow()]]);
    const page = await new ReceiptsService(db).list(USER_ID, { limit: 20, offset: 40 });
    expect(page).toMatchObject({ hasMore: false, limit: 20, offset: 40 });
  });
});

describe('ReceiptsService.get', () => {
  it('returns the receipt with mapped lines', async () => {
    const { db } = createFakeDb([
      [summaryRow({ storeName: null, chainName: null })],
      [
        {
          id: 'line-1',
          receiptId: RECEIPT_ID,
          chainSku: 'J6301170',
          rawString: 'SAPUN ZA PRAVEWE BAL',
          qty: '1.000',
          unitPrice: '79.00',
          lineTotal: '79.00',
          vatClass: VatClassEnum.Standard,
          goldProductId: null,
          productName: null,
        },
      ],
    ]);

    const receipt = await new ReceiptsService(db).get(USER_ID, RECEIPT_ID);

    expect(receipt.storeName).toBeUndefined();
    expect(receipt.lines).toEqual([
      {
        id: 'line-1',
        receiptId: RECEIPT_ID,
        chainSku: 'J6301170',
        rawString: 'SAPUN ZA PRAVEWE BAL',
        qty: 1,
        unitPrice: 79,
        lineTotal: 79,
        vatClass: VatClassEnum.Standard,
        goldProductId: undefined,
        productName: undefined,
      },
    ]);
  });

  it("404s when the receipt doesn't exist or isn't the user's", async () => {
    // the query filters on (id, userId) together, so both cases look the same
    const { db } = createFakeDb([[]]);
    await expect(new ReceiptsService(db).get(USER_ID, RECEIPT_ID)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});

describe('ReceiptsService.spending', () => {
  it('maps months and top products to numbers', async () => {
    const { db } = createFakeDb([
      [{ month: '2026-09', total: '1234.50', receiptCount: 3 }],
      [
        { goldProductId: 'gold-1', name: 'Milk 1L', purchaseDays: ['2026-09-08', '2026-09-01'], total: '300.00', qty: '5.000', lineCount: 5 },
        { goldProductId: null, name: 'SAPUN ZA PRAVEWE BAL', total: '79.00', qty: '1.000', lineCount: 1 },
      ],
    ]);

    const summary = await new ReceiptsService(db).spending(USER_ID);

    expect(summary).toEqual({
      months: [{ month: '2026-09', total: 1234.5, receiptCount: 3 }],
      topProducts: [
        { goldProductId: 'gold-1', name: 'Milk 1L', purchaseDays: ['2026-09-08', '2026-09-01'], total: 300, qty: 5, lineCount: 5 },
        { goldProductId: undefined, name: 'SAPUN ZA PRAVEWE BAL', total: 79, qty: 1, lineCount: 1 },
      ],
    });
  });
});

describe('ReceiptsService.spending month buckets', () => {
  it('groups by the Skopje calendar month with an inline zone, not a bound parameter', async () => {
    const { db, calls } = createFakeDb([[], []]);
    await new ReceiptsService(db).spending(USER_ID);

    const groupBy = calls.find((c) => c.method === 'groupBy');
    const rendered = new PgDialect().sqlToQuery(groupBy?.args[0] as SQL);
    expect(rendered.sql).toBe(
      `to_char(date_trunc('month', "receipts"."purchased_at" at time zone 'Europe/Skopje'), 'YYYY-MM')`,
    );
    // a bound $n here would differ between SELECT and GROUP BY and break the query
    expect(rendered.params).toEqual([]);
  });
});

describe('ReceiptsService.upload with a code whose receipt number was lost', () => {
  // the phone's camera: every byte over 0x7f is U+FFFD
  const lossyQr = Buffer.concat([
    Buffer.from('AC123456789AC123456789AC00266360', 'latin1'),
    Buffer.from([0x53, 0xef, 0xbf, 0xbd, 0x02, 0x00, 0x00]),
  ]).toString('base64');
  const answer = (lines: string[]) =>
    vi.fn(async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ lines }) }] } }] })));
  const photo = { qrPayloadBase64: lossyQr, ocrLines: [], photoJpegBase64: 'AAAA', draft: true };

  beforeEach(() => {
    vi.stubEnv('RECEIPT_PHOTO_READ_ENABLED', 'true');
    vi.stubEnv('RECEIPT_GEMINI_API_KEY', 'test');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('keys the receipt on the number printed in the photo, reading it once', async () => {
    const fetchMock = answer([...OK_LINES.slice(0, 3), '0172115   ДАТУМ 30-09-2026 12:00:00']);
    vi.stubGlobal('fetch', fetchMock);
    const { db, calls } = createFakeDb([[], [], [receiptRow({ receiptNumber: '0172115' })]]);

    await new ReceiptsService(db).upload(USER_ID, photo);

    const inserted = calls.find((c) => c.method === 'values')?.args[0];
    expect(inserted).toMatchObject({ receiptNumber: '0172115', parseStatus: ReceiptParseStatusEnum.Ok, saved: false });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('reads a long receipt in two photos, the repeated rows once', async () => {
    const pages = [OK_LINES.slice(0, 2), [...OK_LINES.slice(0, 3), '0172115   ДАТУМ 30-09-2026 12:00:00']];
    const fetchMock = vi.fn(async (_url: string, init: { body: string }) => {
      const isFirst = init.body.includes('PHOTO1');
      return new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ lines: pages[isFirst ? 0 : 1] }) }] } }] }),
      );
    });
    vi.stubGlobal('fetch', fetchMock);
    const { db, calls } = createFakeDb([[], [], [receiptRow({ receiptNumber: '0172115' })]]);
    await new ReceiptsService(db).upload(USER_ID, {
      qrPayloadBase64: lossyQr,
      ocrLines: [],
      photosJpegBase64: ['PHOTO1', 'PHOTO2'],
      draft: true,
    });
    const values = calls.filter((c) => c.method === 'values').map((c) => c.args[0]);
    expect(values[0]).toMatchObject({ receiptNumber: '0172115', parseStatus: ReceiptParseStatusEnum.Ok });
    expect(values[1]).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('asks for another photo when the number is not on it', async () => {
    vi.stubGlobal('fetch', answer(OK_LINES));
    const { db } = createFakeDb([]);
    await expect(new ReceiptsService(db).upload(USER_ID, photo)).rejects.toMatchObject({
      status: 422,
      response: { code: ReceiptUploadErrorCodeEnum.NumberUnreadable },
    });
  });

  it('is a 503, not a bad code, while photo reading is off', async () => {
    vi.stubEnv('RECEIPT_PHOTO_READ_ENABLED', 'false');
    const { db } = createFakeDb([]);
    await expect(new ReceiptsService(db).upload(USER_ID, photo)).rejects.toMatchObject({ status: 503 });
  });

  it('reads 20 photos a day for an account, then is a 429 with a code, and leaves others alone', async () => {
    const fetchMock = answer(['no number here']);
    vi.stubGlobal('fetch', fetchMock);
    const service = new ReceiptsService(createFakeDb([]).db);
    const long = { qrPayloadBase64: lossyQr, ocrLines: [], photosJpegBase64: ['1', '2', '3', '4', '5'], draft: true };
    for (let i = 0; i < 4; i += 1) await expect(service.upload(USER_ID, long)).rejects.toMatchObject({ status: 422 });
    await expect(service.upload(USER_ID, photo)).rejects.toMatchObject({
      status: 429,
      response: { code: ReceiptUploadErrorCodeEnum.PhotoReadsSpent },
    });
    expect(fetchMock).toHaveBeenCalledTimes(20);
    await expect(service.upload(OTHER_USER_ID, photo)).rejects.toMatchObject({ status: 422 });
  });

  it('stops at the whole site\'s 400, and still takes text read on the device', async () => {
    const fetchMock = answer(['no number here']);
    vi.stubGlobal('fetch', fetchMock);
    const { db } = createFakeDb([[], [], [receiptRow({ receiptNumber: '0172115' })]]);
    const service = new ReceiptsService(db);
    const long = { qrPayloadBase64: lossyQr, ocrLines: [], photosJpegBase64: ['1', '2', '3', '4', '5'], draft: true };
    for (let i = 0; i < 80; i += 1) await expect(service.upload(`user-${i}`, long)).rejects.toMatchObject({ status: 422 });
    await expect(service.upload(USER_ID, photo)).rejects.toMatchObject({ status: 429 });
    expect(fetchMock).toHaveBeenCalledTimes(400);
    await service.upload(USER_ID, { ...photo, ocrLines: [...OK_LINES.slice(0, 3), '8172115   DATYM 30-09-2026 12:00:00'] });
    expect(fetchMock).toHaveBeenCalledTimes(400);
  });

  it("takes the number from the phone's own text when no photo is sent", async () => {
    const { db, calls } = createFakeDb([[], [], [receiptRow({ receiptNumber: '0172115' })]]);
    await new ReceiptsService(db).upload(USER_ID, {
      qrPayloadBase64: lossyQr,
      ocrLines: [...OK_LINES.slice(0, 3), '8172115   DATYM 30-09-2026 12:00:00'],
      draft: true,
    });
    expect(calls.find((c) => c.method === 'values')?.args[0]).toMatchObject({ receiptNumber: '0172115' });
  });
});

describe('ReceiptsService.upload', () => {
  it('returns the existing ok receipt on a re-scan without inserting', async () => {
    const { db, calls } = createFakeDb([[receiptRow()]]);

    const receipt = await new ReceiptsService(db).upload(USER_ID, {
      qrPayloadBase64: QR_BASE64,
      ocrLines: OK_LINES,
    });

    expect(receipt.id).toBe(RECEIPT_ID);
    expect(receipt.total).toBe(79);
    expect(calls.some((c) => c.method === 'insert')).toBe(false);
  });

  it("refuses a receipt another account already uploaded instead of returning that user's row", async () => {
    const { db } = createFakeDb([[receiptRow({ userId: OTHER_USER_ID })]]);

    await expect(
      new ReceiptsService(db).upload(USER_ID, { qrPayloadBase64: QR_BASE64, ocrLines: OK_LINES }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('replaces an earlier total_mismatch upload of the same receipt (the retake)', async () => {
    const { db, calls } = createFakeDb([
      [receiptRow({ parseStatus: ReceiptParseStatusEnum.TotalMismatch })], // dedup lookup
      [], // fiscal device lookup: unregistered
      [], // delete old lines
      [], // delete old receipt
      [receiptRow({ id: 'new-id' })], // insert receipt ... returning
      [], // insert lines
    ]);

    const receipt = await new ReceiptsService(db).upload(USER_ID, {
      qrPayloadBase64: QR_BASE64,
      ocrLines: OK_LINES,
    });

    expect(receipt.id).toBe('new-id');
    expect(calls.filter((c) => c.method === 'delete')).toHaveLength(2);
    const insertedReceipt = calls.filter((c) => c.method === 'values')[0].args[0] as {
      parseStatus: ReceiptParseStatusEnum;
      total: string;
    };
    expect(insertedReceipt).toMatchObject({ parseStatus: ReceiptParseStatusEnum.Ok, total: '79.00' });
  });

  it('with RECEIPTS_ALLOW_RESCAN, replaces an ok receipt (any account) and does not count it again', async () => {
    const { db, calls } = createFakeDb([
      [receiptRow({ userId: OTHER_USER_ID })], // dedup lookup: ok, another account
      [], // fiscal device lookup: unregistered
      [], // delete old lines
      [], // delete old receipt
      [receiptRow({ id: 'new-id' })], // insert receipt ... returning
      [], // insert lines
    ]);
    const config = { get: (key: string) => (key === 'RECEIPTS_ALLOW_RESCAN' ? 'true' : undefined) } as unknown as ConfigService;

    const receipt = await new ReceiptsService(db, config).upload(USER_ID, { qrPayloadBase64: QR_BASE64, ocrLines: OK_LINES });

    expect(receipt.id).toBe('new-id');
    expect(calls.filter((c) => c.method === 'delete')).toHaveLength(2);
    // one insert for the receipt, one for its lines; none into userProductStats
    expect(calls.filter((c) => c.method === 'insert')).toHaveLength(2);
  });

  it('replaces an unsaved draft of the same receipt and stores the new scan as an unsaved draft', async () => {
    const { db, calls } = createFakeDb([
      [receiptRow({ saved: false })], // dedup lookup: an ok draft never saved
      [], // fiscal device lookup: unregistered
      [{ id: RECEIPT_ID }], // the old one is still a draft
      [], // delete old lines
      [], // delete old receipt
      [receiptRow({ id: 'new-id', saved: false })], // insert receipt ... returning
      [], // insert lines
    ]);

    const receipt = await new ReceiptsService(db).upload(USER_ID, {
      qrPayloadBase64: QR_BASE64,
      ocrLines: OK_LINES,
      draft: true,
    });

    expect(receipt).toMatchObject({ id: 'new-id', saved: false });
    expect(calls.filter((c) => c.method === 'delete')).toHaveLength(2);
    expect(calls.filter((c) => c.method === 'values')[0].args[0]).toMatchObject({ saved: false });
    // the receipt and its lines; no stats until it's saved
    expect(calls.filter((c) => c.method === 'insert')).toHaveLength(2);
  });

  it('keeps a saved receipt while it is scanned again: the new scan is a draft beside it', async () => {
    const { db, calls } = createFakeDb([
      [receiptRow({ saved: true, parseStatus: ReceiptParseStatusEnum.TotalMismatch })], // dedup lookup
      [], // fiscal device lookup: unregistered
      [receiptRow({ id: 'new-id', saved: false })], // insert receipt ... returning
      [], // insert lines
    ]);

    const receipt = await new ReceiptsService(db).upload(USER_ID, {
      qrPayloadBase64: QR_BASE64,
      ocrLines: OK_LINES,
      draft: true,
    });

    expect(receipt).toMatchObject({ id: 'new-id', saved: false });
    expect(calls.some((c) => c.method === 'delete')).toBe(false);
  });

  it('stores a mismatching parse as total_mismatch and skips stats', async () => {
    const { db, calls } = createFakeDb([
      [], // no existing
      [], // device lookup
      [receiptRow({ parseStatus: ReceiptParseStatusEnum.TotalMismatch })],
      [],
    ]);
    const service = new ReceiptsService(db);
    const recompute = vi.spyOn(
      service as unknown as { recomputeStats: () => Promise<void> },
      'recomputeStats',
    );

    const receipt = await service.upload(USER_ID, {
      qrPayloadBase64: QR_BASE64,
      ocrLines: [OK_LINES[0], OK_LINES[1], 'ВКУПЕН ПРОМЕТ 99,00'],
    });

    expect(receipt.parseStatus).toBe(ReceiptParseStatusEnum.TotalMismatch);
    const inserted = calls.filter((c) => c.method === 'values')[0].args[0] as {
      parseStatus: ReceiptParseStatusEnum;
    };
    expect(inserted.parseStatus).toBe(ReceiptParseStatusEnum.TotalMismatch);
    expect(recompute).not.toHaveBeenCalled();
  });
});

describe('ReceiptsService.remove', () => {
  it("404s for a receipt that isn't the user's and deletes nothing", async () => {
    const { db, calls } = createFakeDb([[]]);
    await expect(new ReceiptsService(db).remove(OTHER_USER_ID, RECEIPT_ID)).rejects.toBeInstanceOf(NotFoundException);
    expect(calls.some((c) => c.method === 'delete')).toBe(false);
  });

  it('deletes the lines, then the receipt, and leaves stats alone when no line matched', async () => {
    // owned receipt, then no matched lines
    const { db, calls } = createFakeDb([[{ id: RECEIPT_ID }], []]);
    await new ReceiptsService(db).remove(USER_ID, RECEIPT_ID);
    expect(calls.filter((c) => c.method === 'delete')).toHaveLength(2);
  });

  it('rebuilds the stats of the products the receipt held', async () => {
    const GOLD = '44444444-4444-4444-8444-444444444444';
    // owned, one matched product, delete lines and receipt, remaining lines (none)
    const { db, calls } = createFakeDb([[receiptRow({ saved: true })], [{ goldProductId: GOLD }], [], [], []]);
    await new ReceiptsService(db).remove(USER_ID, RECEIPT_ID);
    // lines + receipt + the stats rows
    expect(calls.filter((c) => c.method === 'delete')).toHaveLength(3);
  });

  it("leaves followed products alone when an unsaved draft goes (it never reached the stats)", async () => {
    const { db, calls } = createFakeDb([[receiptRow({ saved: false })], [{ goldProductId: 'gold-1' }]]);
    await new ReceiptsService(db).remove(USER_ID, RECEIPT_ID);
    expect(calls.filter((c) => c.method === 'delete')).toHaveLength(2);
    expect(calls.some((c) => c.method === 'update')).toBe(false);
  });
});

const lineRow = (overrides: Record<string, unknown> = {}) => ({
  id: '44444444-4444-4444-8444-444444444444',
  receiptId: RECEIPT_ID,
  chainSku: null,
  rawString: 'МЛЕКО 1Л',
  qty: '1.000',
  unitPrice: '79.00',
  lineTotal: '79.00',
  vatClass: VatClassEnum.Reduced5,
  goldProductId: null,
  ...overrides,
});

describe('ReceiptsService.save', () => {
  it('saves a draft whose lines add up as ok', async () => {
    const { db, calls } = createFakeDb([
      [receiptRow({ saved: false, parseStatus: ReceiptParseStatusEnum.TotalMismatch })],
      [lineRow()],
      [], // no earlier saved scan
      [receiptRow({ saved: true })],
    ]);

    const receipt = await new ReceiptsService(db).save(USER_ID, RECEIPT_ID);

    expect(receipt.saved).toBe(true);
    expect(calls.find((c) => c.method === 'set')?.args[0]).toMatchObject({
      saved: true,
      parseStatus: ReceiptParseStatusEnum.Ok,
    });
  });

  it('leaves a saved receipt alone', async () => {
    const { db, calls } = createFakeDb([[receiptRow({ saved: true })]]);

    await new ReceiptsService(db).save(USER_ID, RECEIPT_ID);

    expect(calls.some((c) => c.method === 'update')).toBe(false);
  });

  it("404s for a receipt that isn't the user's", async () => {
    const { db } = createFakeDb([[]]);
    await expect(new ReceiptsService(db).save(USER_ID, RECEIPT_ID)).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('ReceiptsService.resolveLine', () => {
  it("doesn't re-match a saved receipt's line", async () => {
    const { db, calls } = createFakeDb([
      [{ id: RECEIPT_ID, storeId: null, chainId: 'chain-1', purchasedAt: new Date(), parseStatus: ReceiptParseStatusEnum.Ok, saved: true }],
      [lineRow()],
      [{ line: lineRow(), productName: null, productNameEn: null, productImageUrl: null }],
    ]);

    const line = await new ReceiptsService(db).resolveLine(USER_ID, RECEIPT_ID, lineRow().id);

    expect(line.rawString).toBe('МЛЕКО 1Л');
    expect(calls.some((c) => c.method === 'update')).toBe(false);
  });
});

describe('ReceiptsService.matchLine', () => {
  const OLD = '55555555-5555-4555-8555-555555555555';
  const NEW = '66666666-6666-4666-8666-666666666666';
  const owned = { id: RECEIPT_ID, storeId: null, chainId: 'chain-1', purchasedAt: new Date('2026-09-30T10:00:00.000Z'), parseStatus: ReceiptParseStatusEnum.Ok, saved: true, createdAt: new Date('2026-09-30T10:05:00.000Z') };
  const silver = { id: 'silver-2', chainId: 'chain-1', chainSku: null };
  const run = async (previous: string, picked: string, left: unknown[]) => {
    const { db, calls } = createFakeDb([[owned], [lineRow({ goldProductId: previous })], [silver], [{ goldProductId: picked, name: 'Млеко', nameEn: null, imageUrl: null }]]);
    const service = new ReceiptsService(db);
    const inner = service as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>;
    inner.withDatabasePrice = async (line) => line;
    const counted: unknown[] = [];
    inner.recomputeStats = async (_db, _user, lines) => void counted.push((lines as { goldProductId: string }[])[0].goldProductId);
    // the queue is spent by now but for the line's update: feed the replay
    const select = db.select.bind(db);
    let selects = 0;
    (db as unknown as { select: unknown }).select = (...args: unknown[]) => {
      selects += 1;
      if (selects <= 4) return (select as (...a: unknown[]) => unknown)(...args);
      return createFakeDb([left]).db.select();
    };
    const line = await service.matchLine(USER_ID, RECEIPT_ID, lineRow().id, { silverProductId: silver.id });
    return { line, calls, counted };
  };

  it('moves the purchase when a matched line gets another product', async () => {
    const { line, calls, counted } = await run(OLD, NEW, [{ line: lineRow({ goldProductId: NEW }), purchasedAt: owned.purchasedAt }]);
    expect(line.goldProductId).toBe(NEW);
    // counts start over, the new product is counted once, the old row goes
    expect(calls.filter((c) => c.method === 'set').map((c) => c.args[0])).toContainEqual(expect.objectContaining({ purchaseCount: 0 }));
    expect(counted).toEqual([NEW]);
    expect(calls.filter((c) => c.method === 'delete')).toHaveLength(1);
  });

  it('counts nothing again when the same product is picked', async () => {
    const { calls, counted } = await run(NEW, NEW, []);
    expect(counted).toEqual([]);
    expect(calls.some((c) => c.method === 'delete')).toBe(false);
  });
});

describe('ReceiptsService.upload with a tax number we do not know', () => {
  const chainId = '44444444-4444-4444-8444-444444444444';
  const enabled = ['kipper', 'amaro'].map((slug) => ({ id: slug === 'kipper' ? chainId : OTHER_USER_ID, slug, name: slug }));
  const listed = [{ rawString: 'САПУН ЗА ПРАВЕЊЕ БАЛОНИ' }];
  const store = { id: '55555555-5555-4555-8555-555555555555', address: 'Партизански Одреди 10', name: 'Киппер 1' };
  const other = { ...store, id: '66666666-6666-4666-8666-666666666666', address: 'Илинденска 2' };
  // the check digit fits; one off
  const VALID = '4030007627972';
  const MISREAD = '4030007627973';
  const headed = (name: string, number: string) => [name, 'ПАРТИЗАНСКИ ОДРЕДИ 10', `ДАН.БРОЈ: ${number}`, `ДДВ БРОЈ: МК${number}`, ...OK_LINES];
  const upload = async (name: string, results: unknown[][], number = VALID, photo = false) => {
    const { db, calls } = createFakeDb([[], [], [], ...results]); // dedup, fiscal device, known tax numbers
    await new ReceiptsService(db).upload(USER_ID, {
      qrPayloadBase64: QR_BASE64,
      ocrLines: photo ? [] : headed(name, number),
      ...(photo ? { photoJpegBase64: 'AAAA' } : {}),
      draft: true,
    });
    return calls.filter((c) => c.method === 'values').map((c) => c.args[0]);
  };
  const inserted = [receiptRow({ saved: false })];

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('takes the chain from the printed shop name, notes the number and does not remember the store', async () => {
    const values = await upload('КИПЕР МАРКЕТ ДООЕЛ', [enabled, listed, [], [store, other], inserted]);
    expect(values[0]).toEqual([
      { taxNumber: VALID, chainId, deviceSerial: expect.any(String), header: 'КИПЕР МАРКЕТ ДООЕЛ', matchedItems: 1, byAi: false },
    ]);
    expect(values[1]).toMatchObject({ chainId, storeId: store.id });
    expect(values).toHaveLength(3); // the number, the receipt, its lines: no fiscal device
  });

  it('does not note a number whose check digit is wrong', async () => {
    const values = await upload('КИПЕР МАРКЕТ ДООЕЛ', [enabled, [store, other], inserted], MISREAD);
    expect(values[0]).toMatchObject({ chainId, storeId: store.id });
    expect(values).toHaveLength(2);
  });

  it('leaves the chain empty when an ordinary word is all it has and the chain lists none of the items', async () => {
    const values = await upload('АМАРО ДООЕЛ', [enabled, [], inserted]);
    expect(values[0]).toMatchObject({ chainId: undefined });
    expect(values).toHaveLength(2);
  });

  const stubGemini = (chain: string) => {
    vi.stubEnv('RECEIPT_PHOTO_READ_ENABLED', 'true');
    vi.stubEnv('RECEIPT_GEMINI_API_KEY', 'test');
    const fetchMock = vi.fn(async (_url: string, init: { body: string }) => {
      const text = JSON.stringify(init.body.includes('inline_data') ? { lines: headed('КНПЕР ДООЕЛ', VALID) } : { chain });
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }));
    });
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  };

  it("asks the model about a misread name when the photo was read by Gemini, and marks the number as its guess", async () => {
    const fetchMock = stubGemini('kipper');
    const values = await upload('', [enabled, listed, [], [store, other], inserted], VALID, true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(values[0]).toMatchObject([{ taxNumber: VALID, chainId, byAi: true }]);
    expect(values[1]).toMatchObject({ chainId });
  });

  it("drops the model's pick when that chain lists none of the items", async () => {
    stubGemini('kipper');
    const values = await upload('', [enabled, [], inserted], VALID, true);
    expect(values[0]).toMatchObject({ chainId: undefined });
  });

  it('sends nothing to the model for a receipt read on the device', async () => {
    const fetchMock = stubGemini('kipper');
    const values = await upload('КНПЕР ДООЕЛ', [inserted]);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(values[0]).toMatchObject({ chainId: undefined });
  });
});
