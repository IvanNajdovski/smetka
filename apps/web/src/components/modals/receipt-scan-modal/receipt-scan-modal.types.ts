import type { IReceipt } from '@smetka/shared-types';

import type { ReceiptOcrStageEnum } from '@/utils/services/receipt-ocr.services';

/** Nothing to pass: the modal starts at "pick a photo". */
export type TReceiptScanModalConfig = Record<string, never>;

export interface IReceiptScanModalProps {
  config: TReceiptScanModalConfig;
  onClose: () => void;
}

export enum ReceiptScanModeEnum {
  One = 'one',
  Long = 'long',
}

export enum ReceiptScanStepEnum {
  Pick = 'pick',
  Reading = 'reading',
  // the code didn't read on any photo: ask for a close-up of it, last
  CloseUp = 'close-up',
  Uploading = 'uploading',
  // the draft's lines matched one by one: "3 / 10" and the line's text
  Matching = 'matching',
  Result = 'result',
  Saved = 'saved',
}

export type TReceiptScanState =
  // canReadHere: the photos were refused for today, the browser can still read them
  | { step: ReceiptScanStepEnum.Pick; error?: string; canReadHere?: boolean }
  | { step: ReceiptScanStepEnum.Reading; stage: ReceiptOcrStageEnum; share: number }
  | { step: ReceiptScanStepEnum.CloseUp; error?: string }
  | { step: ReceiptScanStepEnum.Uploading; viaPhoto?: boolean }
  | { step: ReceiptScanStepEnum.Matching; receipt: IReceipt; done: number; total: number; current?: string }
  // isLoadFailed: the draft is stored but its lines didn't load (Try again)
  | { step: ReceiptScanStepEnum.Result; receipt: IReceipt; isLoadFailed?: boolean }
  | { step: ReceiptScanStepEnum.Saved; receiptId: string; addedCount: number };

export type TReceiptScanAction =
  | { type: 'start' }
  | { type: 'progress'; stage: ReceiptOcrStageEnum; share: number }
  | { type: 'needCloseUp'; error?: string }
  | { type: 'read'; viaPhoto?: boolean }
  | { type: 'matching'; receipt: IReceipt; done: number; total: number; current?: string }
  | { type: 'uploaded'; receipt: IReceipt }
  | { type: 'loadFailed'; receipt: IReceipt }
  | { type: 'saved'; receiptId: string; addedCount: number }
  | { type: 'failed'; error: string; canReadHere?: boolean }
  | { type: 'reset' };
