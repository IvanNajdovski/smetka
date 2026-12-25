import { ApiError } from '@smetka/api-client';
import { ReceiptUploadErrorCodeEnum } from '@smetka/shared-types';

import { CaptureErrorEnum, CaptureStepEnum } from './use-capture-flow.types';
import type { TCaptureAction, TCaptureState, TScanInput } from './use-capture-flow.types';

export const INITIAL_CAPTURE_STATE: TCaptureState = { step: CaptureStepEnum.ScanQr };

/** a dropped connection right after the upload shouldn't cost the products' matches: the waits before trying again */
export const DRAFT_LOAD_WAITS_MS = [1000, 3000];

/** `load`, tried again after each wait; the last failure is thrown. */
export const retry = async <T>(load: () => Promise<T>, waitsMs: number[]): Promise<T> => {
  for (const wait of waitsMs) {
    try {
      return await load();
    } catch {
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
  return load();
};

/**
 * code -> photo -> read on the phone, unless Gemini may read it on the server
 * -> upload (a draft) -> matching -> result -> saved.
 * Actions that don't fit the current step are ignored (e.g. a late barcode callback after the QR
 * step is done), which is why every case checks `state.step` first.
 *
 * A retake keeps the scanned QR: it's the same physical receipt, and the
 * server replaces an earlier non-ok upload of it (see services/api's
 * ReceiptsService.upload).
 */
export const captureReducer = (state: TCaptureState, action: TCaptureAction): TCaptureState => {
  switch (action.type) {
    case 'qr-scanned':
      return state.step === CaptureStepEnum.ScanQr
        ? { step: CaptureStepEnum.Photo, qrPayloadBase64: action.qrPayloadBase64 }
        : state;

    case 'recognizing':
      return state.step === CaptureStepEnum.Photo
        ? { step: CaptureStepEnum.Recognizing, qrPayloadBase64: state.qrPayloadBase64 }
        : state;

    case 'ocr-failed':
      return state.step === CaptureStepEnum.Recognizing
        ? { step: CaptureStepEnum.Photo, qrPayloadBase64: state.qrPayloadBase64, error: action.error }
        : state;

    // straight from the photo when Gemini reads it, else after the phone has
    case 'read':
      return state.step === CaptureStepEnum.Photo || state.step === CaptureStepEnum.Recognizing
        ? { step: CaptureStepEnum.Uploading, qrPayloadBase64: state.qrPayloadBase64, input: action.input }
        : state;

    case 'upload-retried':
      return state.step === CaptureStepEnum.SendFailed
        ? { step: CaptureStepEnum.Uploading, qrPayloadBase64: state.qrPayloadBase64, input: state.input }
        : state;

    case 'matching':
      return state.step === CaptureStepEnum.Uploading || state.step === CaptureStepEnum.Matching
        ? {
            step: CaptureStepEnum.Matching,
            qrPayloadBase64: state.qrPayloadBase64,
            input: state.input,
            receipt: action.receipt,
            done: action.done,
            total: action.total,
            current: action.current,
          }
        : state;

    case 'upload-succeeded':
      return state.step === CaptureStepEnum.Uploading || state.step === CaptureStepEnum.Matching
        ? {
            step: CaptureStepEnum.Result,
            qrPayloadBase64: state.qrPayloadBase64,
            input: state.input,
            receipt: action.receipt,
          }
        : state;

    case 'saved':
      return state.step === CaptureStepEnum.Result
        ? { step: CaptureStepEnum.Saved, receiptId: action.receiptId, addedCount: action.addedCount }
        : state;

    case 'upload-failed':
      return state.step === CaptureStepEnum.Uploading
        ? {
            step: CaptureStepEnum.SendFailed,
            qrPayloadBase64: state.qrPayloadBase64,
            input: state.input,
            error: action.error,
          }
        : state;

    // sending the same photo again can't help: take another, the QR is kept
    case 'photo-rejected':
      return state.step === CaptureStepEnum.Uploading
        ? { step: CaptureStepEnum.Photo, qrPayloadBase64: state.qrPayloadBase64, error: action.error }
        : state;

    // the server couldn't read the QR payload at all — scanning again is the only fix
    case 'qr-rejected':
      return { step: CaptureStepEnum.ScanQr, error: action.error };

    case 'retake-photo':
      return 'qrPayloadBase64' in state
        ? { step: CaptureStepEnum.Photo, qrPayloadBase64: state.qrPayloadBase64 }
        : state;

    case 'restart':
      return INITIAL_CAPTURE_STATE;
  }
};

/** the text the phone read, empty when Gemini read the photo */
export const readOnPhone = (input: TScanInput): string[] => ('ocrLines' in input ? input.ocrLines : []);

const errorCode = (body: unknown): unknown =>
  typeof body === 'object' && body !== null && 'code' in body ? body.code : undefined;

/** Which step a failed upload goes back to. Only a bad code means scanning it again. */
export const uploadErrorToAction = (error: unknown): TCaptureAction => {
  if (!(error instanceof ApiError)) return { type: 'upload-failed', error: CaptureErrorEnum.UploadFailed };
  switch (error.status) {
    case 422:
      return errorCode(error.body) === ReceiptUploadErrorCodeEnum.NumberUnreadable
        ? { type: 'photo-rejected', error: CaptureErrorEnum.NumberUnreadable }
        : { type: 'qr-rejected', error: CaptureErrorEnum.QrRejected };
    case 409:
      return { type: 'upload-failed', error: CaptureErrorEnum.OtherAccount };
    case 503:
      return { type: 'upload-failed', error: CaptureErrorEnum.ReadingUnavailable };
    default:
      return { type: 'upload-failed', error: CaptureErrorEnum.UploadFailed };
  }
};
