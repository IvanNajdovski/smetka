import assert from 'node:assert/strict';
import { test } from 'node:test';

import { repeatsCategory } from './product-card.helpers';

const exotic = { category: { id: 'exotic' }, categoryName: 'Егзотично овошје', name: 'Ананас Свеж' };

test('a card names its subcategory unless the list or the product name already does', () => {
  assert.equal(repeatsCategory(exotic), false);
  assert.equal(repeatsCategory({ ...exotic, currentCategoryId: 'apples' }), false);
  assert.equal(repeatsCategory({ ...exotic, currentCategoryId: 'exotic' }), true);
  assert.equal(repeatsCategory({ category: { id: 'bananas' }, categoryName: 'Банани', name: 'БАНАНИ' }), true);
});
