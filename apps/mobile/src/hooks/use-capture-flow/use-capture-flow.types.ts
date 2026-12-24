import type { IReceipt } from '@smetka/shared-types';

export enum CaptureStepEnum {
  ScanQr = 'scan-qr',
  Photo = 'photo',
  Recognizing = 'recognizing',
  Uploading = 'uploading',
  /** read, but not sent: try again without a new photo */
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
  UploadFailed = 'uploadFailed',
  /** another account has this receipt */
  OtherAccount = 'otherAccount',
  /** the server couldn't read the code's payload at all */
  QrRejected = 'qrRejected',
}

export type TCaptureState =
  | { step: CaptureStepEnum.ScanQr; error?: CaptureErrorEnum }
  | { step: CaptureStepEnum.Photo; qrPayloadBase64: string; error?: CaptureErrorEnum }
  | { step: CaptureStepEnum.Recognizing; qrPayloadBase64: string }
  | { step: CaptureStepEnum.Uploading; qrPayloadBase64: string; lines: string[] }
  | { step: CaptureStepEnum.SendFailed; qrPayloadBase64: string; lines: string[]; error: CaptureErrorEnum }
  | {
      step: CaptureStepEnum.Matching;
      qrPayloadBase64: string;
      lines: string[];
      receipt: IReceipt;
      done: number;
      total: number;
      current?: string;
    }
  | { step: CaptureStepEnum.Result; qrPayloadBase64: string; lines: string[]; receipt: IReceipt }
  | { step: CaptureStepEnum.Saved; receiptId: string; addedCount: number };

export type TCaptureAction =
  | { type: 'qr-scanned'; qrPayloadBase64: string }
  | { type: 'photo-taken' }
  | { type: 'ocr-succeeded'; lines: string[] }
  | { type: 'ocr-failed'; error: CaptureErrorEnum }
  | { type: 'upload-retried' }
  | { type: 'matching'; receipt: IReceipt; done: number; total: number; current?: string }
  | { type: 'upload-succeeded'; receipt: IReceipt }
  | { type: 'upload-failed'; error: CaptureErrorEnum }
  | { type: 'qr-rejected'; error: CaptureErrorEnum }
  | { type: 'saved'; receiptId: string; addedCount: number }
  | { type: 'retake-photo' }
  | { type: 'restart' };
