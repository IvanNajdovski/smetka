import type { IReceipt } from '@smetka/shared-types';

export enum CaptureStepEnum {
  ScanQr = 'scan-qr',
  Photo = 'photo',
  Recognizing = 'recognizing',
  Review = 'review',
  Uploading = 'uploading',
  Result = 'result',
}

export type TCaptureState =
  | { step: CaptureStepEnum.ScanQr; error?: string }
  | { step: CaptureStepEnum.Photo; qrPayloadBase64: string; error?: string }
  | { step: CaptureStepEnum.Recognizing; qrPayloadBase64: string }
  | { step: CaptureStepEnum.Review; qrPayloadBase64: string; lines: string[]; error?: string }
  | { step: CaptureStepEnum.Uploading; qrPayloadBase64: string; lines: string[] }
  | { step: CaptureStepEnum.Result; qrPayloadBase64: string; receipt: IReceipt };

export type TCaptureAction =
  | { type: 'qr-scanned'; qrPayloadBase64: string }
  | { type: 'photo-taken' }
  | { type: 'ocr-succeeded'; lines: string[] }
  | { type: 'ocr-failed'; error: string }
  | { type: 'upload-started' }
  | { type: 'upload-succeeded'; receipt: IReceipt }
  | { type: 'upload-failed'; error: string }
  | { type: 'qr-rejected'; error: string }
  | { type: 'retake-photo' }
  | { type: 'restart' };
