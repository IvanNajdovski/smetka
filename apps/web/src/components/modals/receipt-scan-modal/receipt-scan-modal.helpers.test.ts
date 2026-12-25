import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { IReceipt } from '@smetka/shared-types';

import { ReceiptOcrStageEnum } from '@/utils/services/receipt-ocr.services';

import { progressStep, receiptScanReducer } from './receipt-scan-modal.helpers';
import { ReceiptScanStepEnum } from './receipt-scan-modal.types';

const receipt = { id: 'r1', saved: false } as IReceipt;

test('a draft that does not load keeps its receipt, so it can be retried or deleted', () => {
  const failed = receiptScanReducer({ step: ReceiptScanStepEnum.Uploading }, { type: 'loadFailed', receipt });
  assert.deepEqual(failed, { step: ReceiptScanStepEnum.Result, receipt, isLoadFailed: true });

  const retried = receiptScanReducer(receiptScanReducer(failed, { type: 'read' }), { type: 'uploaded', receipt });
  assert.deepEqual(retried, { step: ReceiptScanStepEnum.Result, receipt });
});

test('looking for the code belongs to the QR step, reading the text to Review', () => {
  const reading = (stage: ReceiptOcrStageEnum) => progressStep({ step: ReceiptScanStepEnum.Reading, stage, share: 0 });
  assert.equal(progressStep({ step: ReceiptScanStepEnum.Pick }), 0);
  assert.equal(reading(ReceiptOcrStageEnum.Qr), 1);
  assert.equal(progressStep({ step: ReceiptScanStepEnum.CloseUp }), 1);
  for (const stage of Object.values(ReceiptOcrStageEnum).filter((s) => s !== ReceiptOcrStageEnum.Qr)) assert.equal(reading(stage), 2);
  assert.equal(progressStep({ step: ReceiptScanStepEnum.Result, receipt }), 2);
});
