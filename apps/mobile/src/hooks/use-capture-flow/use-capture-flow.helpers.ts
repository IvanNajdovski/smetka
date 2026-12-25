import { ApiError } from '@smetka/api-client';
import { ReceiptUploadErrorCodeEnum } from '@smetka/shared-types';
import { MAX_RECEIPT_PHOTOS } from '@smetka/validation';

import { CaptureErrorEnum, CaptureStepEnum } from './use-capture-flow.types';
import type { IReceiptPage, TCaptureAction, TCaptureState, TScanInput } from './use-capture-flow.types';

export const INITIAL_CAPTURE_STATE: TCaptureState = { step: CaptureStepEnum.Photo, pages: [] };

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
 * photo -> read on the phone (a photo that isn't a receipt stops here) ->
 * the code, or for a long receipt more photos until the user says that was
 * the last -> upload (a draft) -> matching -> result -> saved.
 * A photo taken again replaces the old one only once it's read.
 * Actions that don't fit the current step are ignored (e.g. a late barcode callback after the QR
 * step is done), which is why every case checks `state.step` first.
 *
 * Nothing is sent before the code is there, and it always comes last: only
 * then is it known that no more photos follow. A code the server refuses is
 * scanned again with the photos kept.
 */
export const captureReducer = (state: TCaptureState, action: TCaptureAction): TCaptureState => {
  switch (action.type) {
    case 'recognizing':
      return state.step === CaptureStepEnum.Photo
        ? { step: CaptureStepEnum.Recognizing, pages: state.pages, retakeIndex: state.retakeIndex }
        : state;

    case 'ocr-failed':
      return state.step === CaptureStepEnum.Recognizing
        ? { step: CaptureStepEnum.Photo, pages: state.pages, retakeIndex: state.retakeIndex, error: action.error }
        : state;

    case 'read': {
      if (state.step !== CaptureStepEnum.Recognizing) return state;
      const { retakeIndex } = state;
      const pages =
        retakeIndex === undefined
          ? [...state.pages, action.page]
          : state.pages.map((page, index) => (index === retakeIndex ? action.page : page));
      // no room for another: only the code is left
      const isMoreExpected = action.isLong && pages.length < MAX_RECEIPT_PHOTOS;
      return { step: isMoreExpected ? CaptureStepEnum.Photo : CaptureStepEnum.ScanQr, pages };
    }

    case 'photos-done':
      return state.step === CaptureStepEnum.Photo && state.pages.length > 0
        ? { step: CaptureStepEnum.ScanQr, pages: state.pages }
        : state;

    case 'add-photo':
      return state.step === CaptureStepEnum.ScanQr && state.pages.length < MAX_RECEIPT_PHOTOS
        ? { step: CaptureStepEnum.Photo, pages: state.pages }
        : state;

    case 'retake':
      return (state.step === CaptureStepEnum.Photo || state.step === CaptureStepEnum.ScanQr) && state.pages[action.index]
        ? { step: CaptureStepEnum.Photo, pages: state.pages, retakeIndex: action.index }
        : state;

    case 'keep-photo': {
      if (state.step !== CaptureStepEnum.Photo || state.retakeIndex === undefined) return state;
      const isMoreExpected = action.isLong && state.pages.length < MAX_RECEIPT_PHOTOS;
      return { step: isMoreExpected ? CaptureStepEnum.Photo : CaptureStepEnum.ScanQr, pages: state.pages };
    }

    case 'remove': {
      if (state.step !== CaptureStepEnum.Photo && state.step !== CaptureStepEnum.ScanQr) return state;
      const pages = state.pages.filter((_, index) => index !== action.index);
      return { step: pages.length > 0 ? state.step : CaptureStepEnum.Photo, pages };
    }

    case 'qr-scanned':
      return state.step === CaptureStepEnum.ScanQr
        ? { step: CaptureStepEnum.Uploading, qrPayloadBase64: action.qrPayloadBase64, pages: state.pages }
        : state;

    case 'upload-retried':
      return state.step === CaptureStepEnum.SendFailed
        ? {
            step: CaptureStepEnum.Uploading,
            qrPayloadBase64: state.qrPayloadBase64,
            pages: action.onPhone ? withoutPhotos(state.pages) : state.pages,
          }
        : state;

    case 'matching':
      return state.step === CaptureStepEnum.Uploading || state.step === CaptureStepEnum.Matching
        ? {
            step: CaptureStepEnum.Matching,
            qrPayloadBase64: state.qrPayloadBase64,
            pages: state.pages,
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
            pages: state.pages,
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
            pages: state.pages,
            error: action.error,
          }
        : state;

    // sending the same photos again can't help: the number is at the bottom,
    // so only the last one is taken again
    case 'photo-rejected':
      return state.step === CaptureStepEnum.Uploading
        ? { step: CaptureStepEnum.Photo, pages: state.pages.slice(0, -1), error: action.error }
        : state;

    // the server couldn't read the QR payload at all: scan it again, the photos are fine
    case 'qr-rejected':
      return state.step === CaptureStepEnum.Uploading
        ? { step: CaptureStepEnum.ScanQr, pages: state.pages, error: action.error }
        : state;

    case 'restart':
      return INITIAL_CAPTURE_STATE;
  }
};

/** Whether Gemini may read this scan: allowed for every photo, or none is sent. */
export const isReadByGemini = (pages: IReceiptPage[]): boolean => pages.every((page) => page.photoJpegBase64);

/** the same photos, to be sent as the text the phone read */
export const withoutPhotos = (pages: IReceiptPage[]): IReceiptPage[] =>
  pages.map(({ uri, ocrLines }) => ({ uri, ocrLines }));

export const toScanInput = (pages: IReceiptPage[]): TScanInput =>
  isReadByGemini(pages)
    ? { photosJpegBase64: pages.flatMap((page) => page.photoJpegBase64 ?? []) }
    : { ocrPages: pages.map((page) => page.ocrLines) };

/** the text the phone read, empty when Gemini read the photos */
export const readOnPhone = (pages: IReceiptPage[]): string[] =>
  isReadByGemini(pages) ? [] : pages.flatMap((page) => page.ocrLines);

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
    case 429:
      return {
        type: 'upload-failed',
        error:
          errorCode(error.body) === ReceiptUploadErrorCodeEnum.PhotoReadsSpent
            ? CaptureErrorEnum.PhotoReadsSpent
            : CaptureErrorEnum.UploadFailed,
      };
    case 503:
      return { type: 'upload-failed', error: CaptureErrorEnum.ReadingUnavailable };
    default:
      return { type: 'upload-failed', error: CaptureErrorEnum.UploadFailed };
  }
};
