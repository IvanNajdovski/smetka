import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { IReceipt } from '@smetka/shared-types';

import { receiptScanReducer } from './receipt-scan-modal.helpers';
import { ReceiptScanStepEnum } from './receipt-scan-modal.types';

const receipt = { id: 'r1', saved: false } as IReceipt;

test('a draft that does not load keeps its receipt, so it can be retried or deleted', () => {
  const failed = receiptScanReducer({ step: ReceiptScanStepEnum.Uploading }, { type: 'loadFailed', receipt });
  assert.deepEqual(failed, { step: ReceiptScanStepEnum.Result, receipt, isLoadFailed: true });

  const retried = receiptScanReducer(receiptScanReducer(failed, { type: 'read' }), { type: 'uploaded', receipt });
  assert.deepEqual(retried, { step: ReceiptScanStepEnum.Result, receipt });
});
