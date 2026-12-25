import type { IReceipt } from '@smetka/shared-types';

export enum CaptureStepEnum {
  /** first: the photo of the printed items, more than one for a long receipt */
  Photo = 'photo',
  /** then the fiscal code, scanned live (no photo of it) */
  ScanQr = 'scan-qr',
  /** the phone reads the photo: is it a receipt, and its text when Gemini isn't allowed */
  Recognizing = 'recognizing',
  /** the text, or the photo for Gemini to read on the server, is on its way */
  Uploading = 'uploading',
  /** not sent or not read: the same scan can be sent again */
  SendFailed = 'send-failed',
  /** the draft's lines matched one by one: "3 / 10" and the line's text */
  Matching = 'matching',
  /** the draft (or a receipt saved before) with its lines, waiting for Save */
  Result = 'result',
  Saved = 'saved',
}

/** what went wrong, translated where it is shown (messages: `Capture.errors`) */
export enum CaptureErrorEnum {
  NoText = 'noText',
  OcrFailed = 'ocrFailed',
  /** text, but no prices: not a receipt, so it's never sent */
  NotAReceipt = 'photoNotAReceipt',
  /** the receipt number beside the date isn't readable on the photo */
  NumberUnreadable = 'numberUnreadable',
  UploadFailed = 'uploadFailed',
  /** Gemini is off or overloaded (503) */
  ReadingUnavailable = 'readingUnavailable',
  /** no more photos are read today (429): the phone's own text still can be sent */
  PhotoReadsSpent = 'photoReadsSpent',
  /** another account has this receipt */
  OtherAccount = 'otherAccount',
  /** the server couldn't read the code's payload at all */
  QrRejected = 'qrRejected',
}

/** the picture from the camera; `base64` (JPEG) only when the user allows Gemini to read it */
export interface IReceiptPhoto {
  uri: string;
  base64?: string;
}

/** one photo of the receipt, read; a long receipt has several, top to bottom */
export interface IReceiptPage {
  /** the picture's file on the phone, shown back to the user */
  uri: string;
  ocrLines: string[];
  /** only when the user allows Gemini to read it */
  photoJpegBase64?: string;
}

/** what POST /receipts gets to read: the photos when the user allows Gemini, else the text the phone read */
export type TScanInput = { photosJpegBase64: string[] } | { ocrPages: string[][] };

export type TCaptureState =
  // `pages`: the photos kept so far; `retakeIndex`: the one the next photo replaces
  | { step: CaptureStepEnum.Photo; pages: IReceiptPage[]; retakeIndex?: number; error?: CaptureErrorEnum }
  | { step: CaptureStepEnum.Recognizing; pages: IReceiptPage[]; retakeIndex?: number }
  | { step: CaptureStepEnum.ScanQr; pages: IReceiptPage[]; error?: CaptureErrorEnum }
  | { step: CaptureStepEnum.Uploading; qrPayloadBase64: string; pages: IReceiptPage[] }
  | { step: CaptureStepEnum.SendFailed; qrPayloadBase64: string; pages: IReceiptPage[]; error: CaptureErrorEnum }
  | {
      step: CaptureStepEnum.Matching;
      qrPayloadBase64: string;
      pages: IReceiptPage[];
      receipt: IReceipt;
      done: number;
      total: number;
      current?: string;
    }
  | { step: CaptureStepEnum.Result; qrPayloadBase64: string; pages: IReceiptPage[]; receipt: IReceipt }
  | { step: CaptureStepEnum.Saved; receiptId: string; addedCount: number };

export type TCaptureAction =
  | { type: 'qr-scanned'; qrPayloadBase64: string }
  | { type: 'recognizing' }
  | { type: 'ocr-failed'; error: CaptureErrorEnum }
  /** `isLong`: more photos may follow, so the camera stays on them */
  | { type: 'read'; page: IReceiptPage; isLong: boolean }
  | { type: 'photos-done' }
  | { type: 'add-photo' }
  | { type: 'retake'; index: number }
  | { type: 'keep-photo'; isLong: boolean }
  | { type: 'remove'; index: number }
  /** `onPhone`: with the phone's text instead of the photos */
  | { type: 'upload-retried'; onPhone?: boolean }
  | { type: 'matching'; receipt: IReceipt; done: number; total: number; current?: string }
  | { type: 'upload-succeeded'; receipt: IReceipt }
  | { type: 'upload-failed'; error: CaptureErrorEnum }
  | { type: 'photo-rejected'; error: CaptureErrorEnum }
  | { type: 'qr-rejected'; error: CaptureErrorEnum }
  | { type: 'saved'; receiptId: string; addedCount: number }
  | { type: 'restart' };
