import { ReceiptParseStatusEnum } from '@smetka/shared-types';
import type { IReceipt } from '@smetka/shared-types';
import { describe, expect, it } from 'vitest';

import { CAPTURE_NO_TEXT_MESSAGE } from './use-capture-flow.constants';
import { captureReducer, INITIAL_CAPTURE_STATE } from './use-capture-flow.helpers';
import { CaptureStepEnum } from './use-capture-flow.types';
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
      { type: 'upload-started' },
      { type: 'upload-succeeded', receipt: receipt(ReceiptParseStatusEnum.Ok) },
    ]);
    expect(state).toEqual({
      step: CaptureStepEnum.Result,
      qrPayloadBase64: QR,
      receipt: receipt(ReceiptParseStatusEnum.Ok),
    });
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
    expect(state).toEqual({ step: CaptureStepEnum.Photo, qrPayloadBase64: QR, error: CAPTURE_NO_TEXT_MESSAGE });
  });

  it('retakes the photo from a total_mismatch result, keeping the QR', () => {
    const state = run([
      { type: 'qr-scanned', qrPayloadBase64: QR },
      { type: 'photo-taken' },
      { type: 'ocr-succeeded', lines: ['a'] },
      { type: 'upload-started' },
      { type: 'upload-succeeded', receipt: receipt(ReceiptParseStatusEnum.TotalMismatch) },
      { type: 'retake-photo' },
    ]);
    expect(state).toEqual({ step: CaptureStepEnum.Photo, qrPayloadBase64: QR });
  });

  it('keeps the reviewed lines when an upload fails, so it can be retried', () => {
    const state = run([
      { type: 'qr-scanned', qrPayloadBase64: QR },
      { type: 'photo-taken' },
      { type: 'ocr-succeeded', lines: ['a'] },
      { type: 'upload-started' },
      { type: 'upload-failed', error: 'offline' },
    ]);
    expect(state).toEqual({ step: CaptureStepEnum.Review, qrPayloadBase64: QR, lines: ['a'], error: 'offline' });
  });

  it('goes back to scanning when the server rejects the QR', () => {
    const state = run([{ type: 'qr-scanned', qrPayloadBase64: QR }, { type: 'qr-rejected', error: 'bad qr' }]);
    expect(state).toEqual({ step: CaptureStepEnum.ScanQr, error: 'bad qr' });
  });

  it('restarts from anywhere', () => {
    expect(run([{ type: 'qr-scanned', qrPayloadBase64: QR }, { type: 'restart' }])).toBe(INITIAL_CAPTURE_STATE);
  });
});
