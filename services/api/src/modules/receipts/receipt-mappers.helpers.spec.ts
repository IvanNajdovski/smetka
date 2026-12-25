import { describe, expect, it } from 'vitest';

import { VatClassEnum } from '@smetka/shared-types';

import { toReceiptLine } from './receipt-mappers.helpers.js';

const row = {
  id: 'l',
  receiptId: 'r',
  chainSku: null,
  rawString: 'МЛЕКО',
  qty: '1',
  unitPrice: '60.00',
  lineTotal: '60.00',
  vatClass: VatClassEnum.Reduced5,
  goldProductId: 'g',
  productName: 'Млеко',
};

describe('toReceiptLine', () => {
  it("carries the product's department, without the names it lacks", () => {
    const line = toReceiptLine({ ...row, categoryId: 'c', categoryName: 'Млечни производи', categoryNameEn: 'Dairy', categoryNameSq: null });
    expect(line.category).toEqual({ id: 'c', name: 'Млечни производи', nameEn: 'Dairy' });
  });

  it('has no department for a line without one', () => {
    expect(toReceiptLine(row)).not.toHaveProperty('category');
  });
});
