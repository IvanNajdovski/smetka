import { ReceiptScanStepEnum } from './receipt-scan-modal.types';
import type { TReceiptScanAction, TReceiptScanState } from './receipt-scan-modal.types';
import { ReceiptOcrStageEnum } from '@/utils/services/receipt-ocr.services';

/**
 * pick -> reading -> uploading -> matching -> result -> saved; any failure goes back to pick with
 * the reason. When no photo's code reads: close-up -> reading -> ... The
 * photos themselves are the modal's own state, kept through all of it.
 */
export const receiptScanReducer = (state: TReceiptScanState, action: TReceiptScanAction): TReceiptScanState => {
  switch (action.type) {
    case 'start':
      return { step: ReceiptScanStepEnum.Reading, stage: ReceiptOcrStageEnum.Qr, share: 0 };
    case 'progress':
      return state.step === ReceiptScanStepEnum.Reading ? { ...state, stage: action.stage, share: action.share } : state;
    case 'needCloseUp':
      return { step: ReceiptScanStepEnum.CloseUp, error: action.error };
    case 'read':
      return { step: ReceiptScanStepEnum.Uploading, viaPhoto: action.viaPhoto };
    case 'matching':
      return {
        step: ReceiptScanStepEnum.Matching,
        receipt: action.receipt,
        done: action.done,
        total: action.total,
        current: action.current,
      };
    case 'uploaded':
      return { step: ReceiptScanStepEnum.Result, receipt: action.receipt };
    case 'loadFailed':
      return { step: ReceiptScanStepEnum.Result, receipt: action.receipt, isLoadFailed: true };
    case 'saved':
      return { step: ReceiptScanStepEnum.Saved, receiptId: action.receiptId, addedCount: action.addedCount };
    case 'failed':
      return { step: ReceiptScanStepEnum.Pick, error: action.error };
    case 'reset':
      return { step: ReceiptScanStepEnum.Pick };
  }
};
