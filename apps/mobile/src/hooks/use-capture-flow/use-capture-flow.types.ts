import type { IReceipt } from '@smetka/shared-types';

export enum CaptureStepEnum {
  ScanQr = 'scan-qr',
  Photo = 'photo',
  /** the phone reads the photo itself (Gemini not allowed) */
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
  /** the receipt number beside the date isn't readable on the photo */
  NumberUnreadable = 'numberUnreadable',
  UploadFailed = 'uploadFailed',
  /** Gemini is off or overloaded (503) */
  ReadingUnavailable = 'readingUnavailable',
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

/** what POST /receipts gets to read: the photo when the user allows Gemini, else the text the phone read */
export type TScanInput = { photoJpegBase64: string } | { ocrLines: string[] };

export type TCaptureState =
  | { step: CaptureStepEnum.ScanQr; error?: CaptureErrorEnum }
  | { step: CaptureStepEnum.Photo; qrPayloadBase64: string; error?: CaptureErrorEnum }
  | { step: CaptureStepEnum.Recognizing; qrPayloadBase64: string }
  | { step: CaptureStepEnum.Uploading; qrPayloadBase64: string; input: TScanInput }
  | { step: CaptureStepEnum.SendFailed; qrPayloadBase64: string; input: TScanInput; error: CaptureErrorEnum }
  | {
      step: CaptureStepEnum.Matching;
      qrPayloadBase64: string;
      input: TScanInput;
      receipt: IReceipt;
      done: number;
      total: number;
      current?: string;
    }
  | { step: CaptureStepEnum.Result; qrPayloadBase64: string; input: TScanInput; receipt: IReceipt }
  | { step: CaptureStepEnum.Saved; receiptId: string; addedCount: number };

export type TCaptureAction =
  | { type: 'qr-scanned'; qrPayloadBase64: string }
  | { type: 'recognizing' }
  | { type: 'ocr-failed'; error: CaptureErrorEnum }
  | { type: 'read'; input: TScanInput }
  | { type: 'upload-retried' }
  | { type: 'matching'; receipt: IReceipt; done: number; total: number; current?: string }
  | { type: 'upload-succeeded'; receipt: IReceipt }
  | { type: 'upload-failed'; error: CaptureErrorEnum }
  | { type: 'photo-rejected'; error: CaptureErrorEnum }
  | { type: 'qr-rejected'; error: CaptureErrorEnum }
  | { type: 'saved'; receiptId: string; addedCount: number }
  | { type: 'retake-photo' }
  | { type: 'restart' };
