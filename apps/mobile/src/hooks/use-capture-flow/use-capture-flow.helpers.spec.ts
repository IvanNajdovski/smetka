import { ApiError } from '@smetka/api-client';
import { ReceiptParseStatusEnum, ReceiptUploadErrorCodeEnum } from '@smetka/shared-types';
import type { IReceipt } from '@smetka/shared-types';
import { describe, expect, it } from 'vitest';

import { captureReducer, INITIAL_CAPTURE_STATE, readOnPhone, retry, toScanInput, uploadErrorToAction } from './use-capture-flow.helpers';
import { CaptureErrorEnum, CaptureStepEnum } from './use-capture-flow.types';
import type { TCaptureAction, TCaptureState } from './use-capture-flow.types';

const QR = 'QUMxMjM=';
const PAGE = { uri: 'file:///1.jpg', ocrLines: ['a'], photoJpegBase64: '/9j/4AAQ' };
const PAGES = [PAGE];
const receipt = (parseStatus: ReceiptParseStatusEnum): IReceipt => ({
  id: 'r1',
  userId: 'u1',
  deviceSerial: 'AC123',
  receiptNumber: '42',
  purchasedAt: '2026-09-30T10:00:00.000Z',
  total: 79,
  vatTotal: 12.05,
  parseStatus,
  saved: true,
});

const SCANNED: TCaptureAction[] = [
  { type: 'recognizing' },
  { type: 'read', page: PAGE, isLong: false },
  { type: 'qr-scanned', qrPayloadBase64: QR },
];

const run = (actions: TCaptureAction[], from: TCaptureState = INITIAL_CAPTURE_STATE) =>
  actions.reduce(captureReducer, from);

describe('captureReducer', () => {
  it('walks the happy path to a result', () => {
    const state = run([
      ...SCANNED,
      { type: 'upload-succeeded', receipt: receipt(ReceiptParseStatusEnum.Ok) },
    ]);
    expect(state).toEqual({
      step: CaptureStepEnum.Result,
      qrPayloadBase64: QR,
      pages: PAGES,
      receipt: receipt(ReceiptParseStatusEnum.Ok),
    });
  });

  it('shows matching progress between the upload and the result', () => {
    const draft = receipt(ReceiptParseStatusEnum.Ok);
    const matching = run([
      ...SCANNED,
      { type: 'matching', receipt: draft, done: 0, total: 2, current: 'a' },
      { type: 'matching', receipt: draft, done: 1, total: 2, current: 'b' },
    ]);
    expect(matching).toEqual({
      step: CaptureStepEnum.Matching,
      qrPayloadBase64: QR,
      pages: PAGES,
      receipt: draft,
      done: 1,
      total: 2,
      current: 'b',
    });
    expect(captureReducer(matching, { type: 'upload-succeeded', receipt: draft }).step).toBe(CaptureStepEnum.Result);
  });

  it('ignores matching progress outside the upload', () => {
    const state = run([{ type: 'matching', receipt: receipt(ReceiptParseStatusEnum.Ok), done: 0, total: 1 }]);
    expect(state).toEqual(INITIAL_CAPTURE_STATE);
  });

  it('sends nothing until both the photo and the code are there', () => {
    const photo = run([{ type: 'recognizing' }, { type: 'read', page: PAGE, isLong: false }]);
    expect(photo).toEqual({ step: CaptureStepEnum.ScanQr, pages: PAGES });
    expect(captureReducer(photo, { type: 'qr-scanned', qrPayloadBase64: QR })).toEqual({
      step: CaptureStepEnum.Uploading,
      qrPayloadBase64: QR,
      pages: PAGES,
    });
  });

  it('ignores a code before the photo, and a second one after it', () => {
    expect(run([{ type: 'qr-scanned', qrPayloadBase64: QR }])).toBe(INITIAL_CAPTURE_STATE);
    const sent = run(SCANNED);
    expect(captureReducer(sent, { type: 'qr-scanned', qrPayloadBase64: 'other' })).toBe(sent);
  });

  const page = (n: number) => ({ uri: `file:///${n}.jpg`, ocrLines: [`${n}`] });
  const photo = (n: number, isLong = true): TCaptureAction[] => [{ type: 'recognizing' }, { type: 'read', page: page(n), isLong }];

  it('goes back to the photo when it is not a receipt, keeping the earlier ones', () => {
    expect(run([...photo(1), { type: 'recognizing' }, { type: 'ocr-failed', error: CaptureErrorEnum.NotAReceipt }])).toEqual({
      step: CaptureStepEnum.Photo,
      pages: [page(1)],
      error: CaptureErrorEnum.NotAReceipt,
    });
  });

  it('stays on photos of a long receipt until the user is done', () => {
    const two = run([...photo(1), ...photo(2)]);
    expect(two).toEqual({ step: CaptureStepEnum.Photo, pages: [page(1), page(2)] });
    expect(captureReducer(two, { type: 'photos-done' })).toEqual({ step: CaptureStepEnum.ScanQr, pages: [page(1), page(2)] });
    expect(run([{ type: 'photos-done' }])).toBe(INITIAL_CAPTURE_STATE);
  });

  it('goes to the code by itself after the fifth photo, and takes no sixth', () => {
    const five = run([1, 2, 3, 4, 5].flatMap((n) => photo(n)));
    expect(five).toMatchObject({ step: CaptureStepEnum.ScanQr, pages: [page(1), page(2), page(3), page(4), page(5)] });
    expect(captureReducer(five, { type: 'add-photo' })).toBe(five);
  });

  it('adds photos to a receipt that turned out longer than one', () => {
    expect(run([...photo(1, false), { type: 'add-photo' }, ...photo(2)])).toEqual({
      step: CaptureStepEnum.Photo,
      pages: [page(1), page(2)],
    });
  });

  it('replaces a photo taken again in its place, and only once it is read', () => {
    const again = run([...photo(1), ...photo(2), ...photo(3), { type: 'retake', index: 1 }]);
    expect(again).toEqual({ step: CaptureStepEnum.Photo, pages: [page(1), page(2), page(3)], retakeIndex: 1 });
    expect(run(photo(9), again)).toEqual({ step: CaptureStepEnum.Photo, pages: [page(1), page(9), page(3)] });
    const failed = run([{ type: 'recognizing' }, { type: 'ocr-failed', error: CaptureErrorEnum.NoText }], again);
    expect(failed).toEqual({ ...again, error: CaptureErrorEnum.NoText });
    expect(captureReducer(failed, { type: 'keep-photo', isLong: true })).toEqual({
      step: CaptureStepEnum.Photo,
      pages: [page(1), page(2), page(3)],
    });
  });

  it('takes the only photo of a short receipt again, then the code', () => {
    const again = run([...photo(1, false), { type: 'retake', index: 0 }]);
    expect(run(photo(2, false), again)).toEqual({ step: CaptureStepEnum.ScanQr, pages: [page(2)] });
    expect(captureReducer(again, { type: 'keep-photo', isLong: false })).toEqual({ step: CaptureStepEnum.ScanQr, pages: [page(1)] });
  });

  it('deletes any photo; without one left it starts with the photo again', () => {
    const two = run([...photo(1), ...photo(2), { type: 'photos-done' }]);
    const one = captureReducer(two, { type: 'remove', index: 0 });
    expect(one).toEqual({ step: CaptureStepEnum.ScanQr, pages: [page(2)] });
    expect(captureReducer(one, { type: 'remove', index: 0 })).toEqual({ step: CaptureStepEnum.Photo, pages: [] });
    const reading = run([...photo(1), { type: 'recognizing' }]);
    expect(captureReducer(reading, { type: 'remove', index: 0 })).toBe(reading);
  });

  it('keeps the photo when an upload fails, so it can be sent again', () => {
    const state = run([
      ...SCANNED,
      { type: 'upload-failed', error: CaptureErrorEnum.UploadFailed },
    ]);
    expect(state).toEqual({ step: CaptureStepEnum.SendFailed, qrPayloadBase64: QR, pages: PAGES, error: CaptureErrorEnum.UploadFailed });
    expect(captureReducer(state, { type: 'upload-retried' })).toEqual({ step: CaptureStepEnum.Uploading, qrPayloadBase64: QR, pages: PAGES });
  });

  it('takes only the last photo again when the receipt number is unreadable', () => {
    const uploading: TCaptureState = { step: CaptureStepEnum.Uploading, qrPayloadBase64: QR, pages: [PAGE, PAGE] };
    expect(captureReducer(uploading, { type: 'photo-rejected', error: CaptureErrorEnum.NumberUnreadable })).toEqual({
      step: CaptureStepEnum.Photo,
      pages: PAGES,
      error: CaptureErrorEnum.NumberUnreadable,
    });
  });

  it('scans the code again when the server rejects it, keeping the photo', () => {
    const state = run([...SCANNED, { type: 'qr-rejected', error: CaptureErrorEnum.QrRejected }]);
    expect(state).toEqual({ step: CaptureStepEnum.ScanQr, pages: PAGES, error: CaptureErrorEnum.QrRejected });
  });

  it('ends on saved, only from a result', () => {
    const saved: TCaptureAction = { type: 'saved', receiptId: 'r1', addedCount: 3 };
    expect(run([saved])).toBe(INITIAL_CAPTURE_STATE);
    const result: TCaptureState = {
      step: CaptureStepEnum.Result,
      qrPayloadBase64: QR,
      pages: PAGES,
      receipt: receipt(ReceiptParseStatusEnum.Ok),
    };
    expect(run([saved], result)).toEqual({ step: CaptureStepEnum.Saved, receiptId: 'r1', addedCount: 3 });
  });

  it('restarts from anywhere', () => {
    expect(run([...SCANNED, { type: 'restart' }])).toBe(INITIAL_CAPTURE_STATE);
  });
});

describe('toScanInput', () => {
  const text = { uri: 'file:///2.jpg', ocrLines: ['b'] };
  it('sends the photos only when Gemini was allowed for every one', () => {
    expect(toScanInput([PAGE, PAGE])).toEqual({ photosJpegBase64: ['/9j/4AAQ', '/9j/4AAQ'] });
    expect(toScanInput([PAGE, text])).toEqual({ ocrPages: [['a'], ['b']] });
    expect(readOnPhone([PAGE])).toEqual([]);
    expect(readOnPhone([PAGE, text])).toEqual(['a', 'b']);
  });
});

describe('retry', () => {
  it('gives the first success, and throws once the waits run out', async () => {
    let calls = 0;
    const failing = (times: number) => async () => {
      calls += 1;
      if (calls <= times) throw new Error(`try ${calls}`);
      return 'draft';
    };
    await expect(retry(failing(2), [0, 0])).resolves.toBe('draft');
    calls = 0;
    await expect(retry(failing(9), [0, 0])).rejects.toThrow('try 3');
    expect(calls).toBe(3);
  });
});

describe('reading on the phone after the photos were refused', () => {
  it('sends the text of every photo and no photo', () => {
    const pages = [
      { uri: 'a', ocrLines: ['one'], photoJpegBase64: 'A' },
      { uri: 'b', ocrLines: ['two'], photoJpegBase64: 'B' },
    ];
    const next = captureReducer(
      { step: CaptureStepEnum.SendFailed, qrPayloadBase64: 'qr', pages, error: CaptureErrorEnum.PhotoReadsSpent },
      { type: 'upload-retried', onPhone: true },
    );
    expect(next.step).toBe(CaptureStepEnum.Uploading);
    expect(toScanInput('pages' in next ? next.pages : [])).toEqual({ ocrPages: [['one'], ['two']] });
  });
});

describe('uploadErrorToAction', () => {
  it.each([
    ['a bad code', new ApiError(422, { message: 'Unrecognized QR payload' }), 'qr-rejected', CaptureErrorEnum.QrRejected],
    [
      'no receipt number on the photo',
      new ApiError(422, { code: ReceiptUploadErrorCodeEnum.NumberUnreadable }),
      'photo-rejected',
      CaptureErrorEnum.NumberUnreadable,
    ],
    ["another account's receipt", new ApiError(409, {}), 'upload-failed', CaptureErrorEnum.OtherAccount],
    ['Gemini off or overloaded', new ApiError(503, {}), 'upload-failed', CaptureErrorEnum.ReadingUnavailable],
    [
      'no more photos read today',
      new ApiError(429, { code: ReceiptUploadErrorCodeEnum.PhotoReadsSpent }),
      'upload-failed',
      CaptureErrorEnum.PhotoReadsSpent,
    ],
    ['too many requests', new ApiError(429, {}), 'upload-failed', CaptureErrorEnum.UploadFailed],
    ['no connection', new TypeError('Network request failed'), 'upload-failed', CaptureErrorEnum.UploadFailed],
  ])('%s', (_label, error, type, expected) => {
    expect(uploadErrorToAction(error)).toEqual({ type, error: expected });
  });
});
