import { ReceiptOcrStageEnum } from '@/utils/services/receipt-ocr.services';

export const STAGE_LABELS: Record<ReceiptOcrStageEnum, string> = {
  [ReceiptOcrStageEnum.Qr]: 'Looking for the receipt’s code…',
  [ReceiptOcrStageEnum.Loading]: 'Getting the text reader ready (first time only)…',
  [ReceiptOcrStageEnum.Reading]: 'Reading the receipt…',
};

export const CLOSE_UP_FAILED_MESSAGE =
  'The code still couldn’t be read. Hold the phone closer, keep the code flat and out of shadow, and try again.';
export const NO_TEXT_MESSAGE = 'No text could be read from the photo. Try a sharper, brighter photo.';
export const READ_FAILED_MESSAGE = 'Reading the photo failed. Try again.';
export const SAVE_FAILED_MESSAGE = 'The receipt couldn’t be saved. Try Save again.';
export const UPLOAD_FAILED_MESSAGE = 'The receipt couldn’t be saved. Try again.';
