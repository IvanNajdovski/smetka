import assert from 'node:assert/strict';
import { test } from 'node:test';

import { NotificationKindEnum } from '@smetka/shared-types';
import type { IWebNotification } from '@smetka/shared-types';

import { inboxColumns } from './notification-inbox.helpers';

const row = (id: string, kind: NotificationKindEnum) => ({ id, kind }) as IWebNotification;
const { Available, Cheaper, Promotion, Weekly } = NotificationKindEnum;
const kinds = (rows: IWebNotification[]) => inboxColumns(rows).map((column) => column.map((group) => group.kind));

test('each kind has its column, a fourth goes under the third', () => {
  assert.deepEqual(kinds([]), []);
  assert.deepEqual(kinds([row('1', Weekly), row('2', Promotion), row('3', Promotion)]), [[Promotion], [Weekly]]);
  assert.deepEqual(kinds([row('1', Weekly), row('2', Promotion), row('3', Cheaper), row('4', Available)]), [
    [Available],
    [Cheaper],
    [Promotion, Weekly],
  ]);
});
