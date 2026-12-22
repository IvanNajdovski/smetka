import type { TPushTokenInput, TRemovePushTokenInput } from '@smetka/validation';

import { removePushToken, setPushToken } from '@/api/services/push/push.service';
import { PUSH_REGISTRATIONS_STORAGE_KEY } from '@/utils/constants/storage.constants';
import { StorageServices } from '@/utils/services/storage.services';

// Which accounts the server may send this phone notifications for, kept on
// the phone until the server confirms a removal: one that failed is tried
// again later, signed in or not. One request at a time, in order, so a slow
// registration never lands after the removal that followed it.
let queue: Promise<unknown> = Promise.resolve();
const inTurn = <T>(step: () => Promise<T>): Promise<T> => {
  const run = queue.then(step);
  queue = run.catch(() => undefined);
  return run;
};

const read = async () => (await StorageServices.get<TRemovePushTokenInput[]>(PUSH_REGISTRATIONS_STORAGE_KEY)) ?? [];
const write = (next: TRemovePushTokenInput[]) =>
  next.length
    ? StorageServices.set(PUSH_REGISTRATIONS_STORAGE_KEY, next)
    : StorageServices.delete(PUSH_REGISTRATIONS_STORAGE_KEY);

/** false when `isWanted` no longer holds once it's this one's turn; rejects
 *  when the request fails */
export const registerPush = (userId: string, input: TPushTokenInput, isWanted: () => boolean): Promise<boolean> =>
  inTurn(async () => {
    if (!isWanted()) return false;
    const entry = { userId, token: input.token };
    // the server has one token per account, and a token on one account only
    const others = (await read()).filter((r) => r.userId !== userId);
    // before asking: the answer may be lost
    await write([...others, entry]);
    await setPushToken(input);
    await write([...others.filter((r) => r.token !== input.token), entry]);
    return true;
  });

/** takes this phone off every account but the one `keep` answers when it's
 *  this one's turn; what fails stays for the next call */
export const releasePush = (keep: () => string | undefined): Promise<void> =>
  inTurn(async () => {
    const known = await read();
    const kept = keep();
    const left: TRemovePushTokenInput[] = [];
    for (const entry of known) {
      const isGone = entry.userId !== kept && (await removePushToken(entry).then(() => true, () => false));
      if (!isGone) left.push(entry);
    }
    if (left.length !== known.length) await write(left);
  });
