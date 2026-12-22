import type { TPushTokenInput } from '@smetka/validation';

import { removePushToken, renewPushToken, setPushToken } from '@/api/services/push/push.service';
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

/** one account on this phone; no token when it isn't known (see releasePush) */
interface IPushRegistration {
  userId: string;
  token?: string;
  /** asked for, not confirmed yet */
  isPending?: boolean;
}

const read = () => StorageServices.get<IPushRegistration[]>(PUSH_REGISTRATIONS_STORAGE_KEY);
// an empty list is kept too: none at all means an app from before the list
const write = (next: IPushRegistration[]) => StorageServices.set(PUSH_REGISTRATIONS_STORAGE_KEY, next);

export enum PushRegisterResultEnum {
  Registered = 'registered',
  /** the server no longer has this phone for the account: turned off, or another phone took over */
  Gone = 'gone',
  /** `isWanted` no longer holds */
  Unwanted = 'unwanted',
}

interface IRegisterOptions {
  userId: string;
  input: TPushTokenInput;
  /** asked again right before the request: it goes out as whoever is signed in then */
  isWanted: () => boolean;
  /** turned on or signed in just now. Else the app only started, and an On
   *  kept on the phone may be out of date: only renewed */
  isNew: boolean;
}

/** rejects when the request fails, or the phone can't store that it was made */
export const registerPush = ({ userId, input, isWanted, isNew }: IRegisterOptions): Promise<PushRegisterResultEnum> =>
  inTurn(async () => {
    if (!isWanted()) return PushRegisterResultEnum.Unwanted;
    const known = (await read()) ?? [];
    const mine = known.filter((r) => r.userId === userId);
    // one that was never confirmed is asked for again, not renewed
    const isPending = isNew || mine.some((r) => r.isPending);
    const entry: IPushRegistration = { userId, token: input.token };
    // one of this account's under another token stays until this one is in
    const others = known.filter((r) => r.userId !== userId || r.token !== input.token);
    // before asking: the answer may be lost, and a registration the phone
    // doesn't know of could never be taken off
    const isNoted = !isPending && others.length < known.length;
    if (!isNoted && !(await write([...others, isPending ? { ...entry, isPending } : entry])))
      throw new Error('Registration not stored');
    if (!isWanted()) return PushRegisterResultEnum.Unwanted;
    if (isPending) await setPushToken(input);
    else {
      const previousToken = mine.find((r) => r.token && r.token !== input.token)?.token;
      const { registered } = await renewPushToken({ ...input, previousToken });
      if (!registered) {
        await write(known.filter((r) => r.userId !== userId));
        return PushRegisterResultEnum.Gone;
      }
    }
    // the server has a token on one account, and one token per account
    await write([...others.filter((r) => r.userId !== userId && r.token !== input.token), entry]);
    return PushRegisterResultEnum.Registered;
  });

interface IReleaseOptions {
  /** the account that stays registered; asked when it's this one's turn */
  keep: () => string | undefined;
  /** the account an app from before the list may have registered */
  legacy: () => string | undefined;
  /** this phone's token, for entries without one; undefined when not to be had now */
  findToken: () => Promise<string | undefined>;
}

/** takes this phone off every account but `keep`; what fails stays for the
 *  next call */
export const releasePush = async ({ keep, legacy, findToken }: IReleaseOptions): Promise<void> => {
  const release = (found?: string) =>
    inTurn(async () => {
      const stored = await read();
      const legacyId = legacy();
      const known = stored ?? (legacyId ? [{ userId: legacyId }] : []);
      const kept = keep();
      const left: IPushRegistration[] = [];
      for (const entry of known) {
        const { userId, token = found } = entry;
        if (userId === kept) {
          left.push(entry);
          continue;
        }
        const isGone = !!token && (await removePushToken({ userId, token }).then(() => true, () => false));
        if (!isGone) left.push({ userId, token });
      }
      if (known.length && (!stored || JSON.stringify(left) !== JSON.stringify(stored))) await write(left);
      return left.some(({ userId, token }) => !token && userId !== keep());
    });
  if (!(await release())) return;
  // outside the turn: it can take long, and a registration mustn't wait for it
  const token = await findToken();
  if (token) await release(token);
};
