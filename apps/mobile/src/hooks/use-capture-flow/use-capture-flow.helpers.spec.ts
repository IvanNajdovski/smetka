import { ReceiptParseStatusEnum } from '@smetka/shared-types';
import type { IReceipt } from '@smetka/shared-types';
import { describe, expect, it } from 'vitest';

import { captureReducer, INITIAL_CAPTURE_STATE, retry } from './use-capture-flow.helpers';
import { CaptureErrorEnum, CaptureStepEnum } from './use-capture-flow.types';
import type { TCaptureAction, TCaptureState } from './use-capture-flow.types';

const QR = 'QUMxMjM=';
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

const run = (actions: TCaptureAction[], from: TCaptureState = INITIAL_CAPTURE_STATE) =>
  actions.reduce(captureReducer, from);

describe('captureReducer', () => {
  it('walks the happy path to a result', () => {
    const state = run([
      { type: 'qr-scanned', qrPayloadBase64: QR },
      { type: 'photo-taken' },
      { type: 'ocr-succeeded', lines: ['a', 'b'] },
      { type: 'upload-succeeded', receipt: receipt(ReceiptParseStatusEnum.Ok) },
    ]);
    expect(state).toEqual({
      step: CaptureStepEnum.Result,
      qrPayloadBase64: QR,
      lines: ['a', 'b'],
      receipt: receipt(ReceiptParseStatusEnum.Ok),
    });
  });

  it('shows matching progress between the upload and the result', () => {
    const draft = receipt(ReceiptParseStatusEnum.Ok);
    const matching = run([
      { type: 'qr-scanned', qrPayloadBase64: QR },
      { type: 'photo-taken' },
      { type: 'ocr-succeeded', lines: ['a', 'b'] },
      { type: 'matching', receipt: draft, done: 0, total: 2, current: 'a' },
      { type: 'matching', receipt: draft, done: 1, total: 2, current: 'b' },
    ]);
    expect(matching).toEqual({
      step: CaptureStepEnum.Matching,
      qrPayloadBase64: QR,
      lines: ['a', 'b'],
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

  it('ignores a second barcode callback once past the QR step', () => {
    const state = run([
      { type: 'qr-scanned', qrPayloadBase64: QR },
      { type: 'qr-scanned', qrPayloadBase64: 'other' },
    ]);
    expect(state).toEqual({ step: CaptureStepEnum.Photo, qrPayloadBase64: QR });
  });

  it('sends an empty OCR result back to the photo step with a message', () => {
    const state = run([
      { type: 'qr-scanned', qrPayloadBase64: QR },
      { type: 'photo-taken' },
      { type: 'ocr-succeeded', lines: [] },
    ]);
    expect(state).toEqual({ step: CaptureStepEnum.Photo, qrPayloadBase64: QR, error: CaptureErrorEnum.NoText });
  });

  it('retakes the photo from a total_mismatch result, keeping the QR', () => {
    const state = run([
      { type: 'qr-scanned', qrPayloadBase64: QR },
      { type: 'photo-taken' },
      { type: 'ocr-succeeded', lines: ['a'] },
      { type: 'upload-succeeded', receipt: receipt(ReceiptParseStatusEnum.TotalMismatch) },
      { type: 'retake-photo' },
    ]);
    expect(state).toEqual({ step: CaptureStepEnum.Photo, qrPayloadBase64: QR });
  });

  it('keeps the read lines when an upload fails, so it can be sent again', () => {
    const state = run([
      { type: 'qr-scanned', qrPayloadBase64: QR },
      { type: 'photo-taken' },
      { type: 'ocr-succeeded', lines: ['a'] },
      { type: 'upload-failed', error: CaptureErrorEnum.UploadFailed },
    ]);
    expect(state).toEqual({ step: CaptureStepEnum.SendFailed, qrPayloadBase64: QR, lines: ['a'], error: CaptureErrorEnum.UploadFailed });
    expect(captureReducer(state, { type: 'upload-retried' })).toEqual({ step: CaptureStepEnum.Uploading, qrPayloadBase64: QR, lines: ['a'] });
  });

  it('goes back to scanning when the server rejects the QR', () => {
    const state = run([{ type: 'qr-scanned', qrPayloadBase64: QR }, { type: 'qr-rejected', error: CaptureErrorEnum.QrRejected }]);
    expect(state).toEqual({ step: CaptureStepEnum.ScanQr, error: CaptureErrorEnum.QrRejected });
  });

  it('ends on saved, only from a result', () => {
    const saved: TCaptureAction = { type: 'saved', receiptId: 'r1', addedCount: 3 };
    expect(run([saved])).toBe(INITIAL_CAPTURE_STATE);
    const result: TCaptureState = {
      step: CaptureStepEnum.Result,
      qrPayloadBase64: QR,
      lines: [],
      receipt: receipt(ReceiptParseStatusEnum.Ok),
    };
    expect(run([saved], result)).toEqual({ step: CaptureStepEnum.Saved, receiptId: 'r1', addedCount: 3 });
  });

  it('restarts from anywhere', () => {
    expect(run([{ type: 'qr-scanned', qrPayloadBase64: QR }, { type: 'restart' }])).toBe(INITIAL_CAPTURE_STATE);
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
