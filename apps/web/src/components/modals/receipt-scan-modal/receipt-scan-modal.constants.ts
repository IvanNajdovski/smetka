import { ReceiptOcrStageEnum } from '@/utils/services/receipt-ocr.services';

// message keys (the Receipts namespace) for the reader's stages and the
// scan's own errors
export const STAGE_LABEL_KEYS = {
  [ReceiptOcrStageEnum.Qr]: 'stageQr',
  [ReceiptOcrStageEnum.Loading]: 'stageLoading',
  [ReceiptOcrStageEnum.Reading]: 'stageReading',
} as const satisfies Record<ReceiptOcrStageEnum, string>;

export const CLOSE_UP_FAILED_KEY = 'closeUpFailed';
export const NO_TEXT_KEY = 'noText';
export const READ_FAILED_KEY = 'readFailed';
export const SAVE_FAILED_KEY = 'saveFailed';
export const UPLOAD_FAILED_KEY = 'uploadFailed';

// remembers the "Let Gemini read the photo" tick between scans
// a new key when what they agree to changes (v2: Google may use the photo), so they're asked again
export const PHOTO_READ_CONSENT_STORAGE_KEY = 'smetka.receiptPhotoRead.v2';
