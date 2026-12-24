import { CaptureErrorEnum, CaptureStepEnum } from './use-capture-flow.types';
import type { TCaptureAction, TCaptureState } from './use-capture-flow.types';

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
 * code -> photo -> OCR -> upload (a draft) -> matching -> result -> saved.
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

    case 'photo-taken':
      return state.step === CaptureStepEnum.Photo
        ? { step: CaptureStepEnum.Recognizing, qrPayloadBase64: state.qrPayloadBase64 }
        : state;

    case 'ocr-succeeded':
      if (state.step !== CaptureStepEnum.Recognizing) return state;
      if (action.lines.length === 0) {
        return {
          step: CaptureStepEnum.Photo,
          qrPayloadBase64: state.qrPayloadBase64,
          error: CaptureErrorEnum.NoText,
        };
      }
      return { step: CaptureStepEnum.Uploading, qrPayloadBase64: state.qrPayloadBase64, lines: action.lines };

    case 'ocr-failed':
      return state.step === CaptureStepEnum.Recognizing
        ? { step: CaptureStepEnum.Photo, qrPayloadBase64: state.qrPayloadBase64, error: action.error }
        : state;

    case 'upload-retried':
      return state.step === CaptureStepEnum.SendFailed
        ? { step: CaptureStepEnum.Uploading, qrPayloadBase64: state.qrPayloadBase64, lines: state.lines }
        : state;

    case 'matching':
      return state.step === CaptureStepEnum.Uploading || state.step === CaptureStepEnum.Matching
        ? {
            step: CaptureStepEnum.Matching,
            qrPayloadBase64: state.qrPayloadBase64,
            lines: state.lines,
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
            lines: state.lines,
            receipt: action.receipt,
          }
        : state;

    case 'saved':
      return state.step === CaptureStepEnum.Result
        ? { step: CaptureStepEnum.Saved, receiptId: action.receiptId, addedCount: action.addedCount }
        : state;

    case 'upload-failed':
      return state.step === CaptureStepEnum.Uploading
        ? { step: CaptureStepEnum.SendFailed, qrPayloadBase64: state.qrPayloadBase64, lines: state.lines, error: action.error }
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
