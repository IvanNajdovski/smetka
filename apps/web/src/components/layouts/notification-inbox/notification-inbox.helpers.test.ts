import assert from 'node:assert/strict';
import { test } from 'node:test';

import { NotificationKindEnum } from '@smetka/shared-types';
import type { IWebNotification } from '@smetka/shared-types';

import { inboxColumns } from './notification-inbox.helpers';

const row = (id: string, kind: NotificationKindEnum) => ({ id, kind }) as IWebNotification;
const { Available, Cheaper, Promotion } = NotificationKindEnum;
const kinds = (rows: IWebNotification[]) => inboxColumns(rows).map((group) => group.kind);

test('each kind that has entries gets its column, in a fixed order', () => {
  assert.deepEqual(kinds([]), []);
  assert.deepEqual(kinds([row('1', Promotion), row('2', Promotion)]), [Promotion]);
  assert.deepEqual(kinds([row('1', Promotion), row('2', Cheaper), row('3', Available)]), [Available, Cheaper, Promotion]);
});
