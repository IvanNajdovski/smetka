import type { IReceipt } from '@smetka/shared-types';

export enum CaptureStepEnum {
  ScanQr = 'scan-qr',
  Photo = 'photo',
  Recognizing = 'recognizing',
  Review = 'review',
  Uploading = 'uploading',
  Result = 'result',
}

/** what went wrong, translated where it is shown (messages: `Capture.errors`) */
export enum CaptureErrorEnum {
  NoText = 'noText',
  OcrFailed = 'ocrFailed',
  UploadFailed = 'uploadFailed',
  /** the server couldn't read the code's payload at all */
  QrRejected = 'qrRejected',
}

export type TCaptureState =
  | { step: CaptureStepEnum.ScanQr; error?: CaptureErrorEnum }
  | { step: CaptureStepEnum.Photo; qrPayloadBase64: string; error?: CaptureErrorEnum }
  | { step: CaptureStepEnum.Recognizing; qrPayloadBase64: string }
  | { step: CaptureStepEnum.Review; qrPayloadBase64: string; lines: string[]; error?: CaptureErrorEnum }
  | { step: CaptureStepEnum.Uploading; qrPayloadBase64: string; lines: string[] }
  | { step: CaptureStepEnum.Result; qrPayloadBase64: string; receipt: IReceipt };

export type TCaptureAction =
  | { type: 'qr-scanned'; qrPayloadBase64: string }
  | { type: 'photo-taken' }
  | { type: 'ocr-succeeded'; lines: string[] }
  | { type: 'ocr-failed'; error: CaptureErrorEnum }
  | { type: 'upload-started' }
  | { type: 'upload-succeeded'; receipt: IReceipt }
  | { type: 'upload-failed'; error: CaptureErrorEnum }
  | { type: 'qr-rejected'; error: CaptureErrorEnum }
  | { type: 'retake-photo' }
  | { type: 'restart' };
