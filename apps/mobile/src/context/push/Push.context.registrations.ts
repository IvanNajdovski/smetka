import type { TPushTokenInput } from '@smetka/validation';

import { removePushToken, renewPushToken, setPushToken, withdrawPush } from '@/api/services/push/push.service';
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
  /** a turning on or sign-in not confirmed yet: repeated until it is (the
   *  server takes each once, so an old one can't undo an Off) */
  attemptId?: string;
}

const read = () => StorageServices.get<IPushRegistration[]>(PUSH_REGISTRATIONS_STORAGE_KEY);
// an empty list is kept too: none at all means an app from before the list
const write = (next: IPushRegistration[]) => StorageServices.set(PUSH_REGISTRATIONS_STORAGE_KEY, next);

const newAttemptId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2).padEnd(8, '0')}`;

const withoutAttempt = ({ userId, token }: IPushRegistration): IPushRegistration => ({ userId, token });

/** someone signed in with notifications on: remembered before the phone's
 *  token is known, which can take until a later launch */
export const notePushIntent = (userId: string, isWanted: () => boolean): Promise<void> =>
  inTurn(async () => {
    if (!isWanted()) return;
    const known = (await read()) ?? [];
    const others = known.filter((r) => r.userId !== userId || r.token).map((r) => (r.userId === userId ? withoutAttempt(r) : r));
    await write([...others, { userId, attemptId: newAttemptId() }]);
  });

export const isPushPending = async (userId: string): Promise<boolean> =>
  ((await read()) ?? []).some((r) => r.userId === userId && !!r.attemptId);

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
  /** turned on just now. Else an attempt not confirmed yet is repeated, and
   *  without one the app only started: an On kept on the phone may be out of
   *  date, so it's only renewed */
  isNew: boolean;
}

/** rejects when the request fails, or the phone can't store that it was made */
export const registerPush = ({ userId, input, isWanted, isNew }: IRegisterOptions): Promise<PushRegisterResultEnum> =>
  inTurn(async () => {
    if (!isWanted()) return PushRegisterResultEnum.Unwanted;
    const known = (await read()) ?? [];
    const mine = known.filter((r) => r.userId === userId);
    const attemptId = isNew ? newAttemptId() : mine.find((r) => r.attemptId)?.attemptId;
    const entry: IPushRegistration = { userId, token: input.token };
    // one of this account's under another token stays until this one is in
    const others = known
      .filter((r) => r.userId !== userId || (r.token !== input.token && !(r.attemptId && !r.token)))
      .map((r) => (r.userId === userId ? withoutAttempt(r) : r));
    // before asking: the answer may be lost, and a registration the phone
    // doesn't know of could never be taken off
    const isNoted = mine.some((r) => r.token === input.token && r.attemptId === attemptId);
    if (!isNoted && !(await write([...others, { ...entry, attemptId }])))
      throw new Error('Registration not stored');
    if (!isWanted()) return PushRegisterResultEnum.Unwanted;
    // what the server may still have, from before the phone's token changed
    const previousTokens = mine.flatMap((r) => (r.token && r.token !== input.token ? [r.token] : [])).slice(-10);
    const { registered } = attemptId
      ? await setPushToken({ ...input, attemptId, previousTokens })
      : await renewPushToken({ ...input, previousTokens });
    if (!registered) {
      // earlier tokens stay listed until each is taken off (releasePush)
      await write(others);
      return PushRegisterResultEnum.Gone;
    }
    // the server has a token on one account, and one token per account
    await write([...others.filter((r) => r.userId !== userId && r.token !== input.token), entry]);
    return PushRegisterResultEnum.Registered;
  });

interface IReleaseOptions {
  /** the account that stays registered; asked when it's this one's turn */
  keep: () => string | undefined;
  /** who is signed in: only they can withdraw their attempt */
  signedIn: () => string | undefined;
  /** the account an app from before the list may have registered */
  legacy: () => string | undefined;
  /** this phone's token, for entries without one; undefined when not to be had now */
  findToken: () => Promise<string | undefined>;
}

/** takes this phone off every account but `keep`; what fails stays for the
 *  next call */
export const releasePush = async ({ keep, signedIn, legacy, findToken }: IReleaseOptions): Promise<void> => {
  const release = (found?: string) =>
    inTurn(async () => {
      const stored = await read();
      const legacyId = legacy();
      const known = stored ?? (legacyId ? [{ userId: legacyId }] : []);
      const kept = keep();
      const left: IPushRegistration[] = [];
      for (const entry of known) {
        const { userId, attemptId, token = found } = entry;
        if (userId === kept) {
          left.push(entry);
          continue;
        }
        const isWithdrawn =
          !attemptId || userId !== signedIn() || (await withdrawPush({ attemptId }).then(() => true, () => false));
        // an attempt without a token never asked for anything
        const isOff = token
          ? await removePushToken({ userId, token }).then(() => true, () => false)
          : !!attemptId;
        if (!isWithdrawn || !isOff) left.push({ userId, token, attemptId: isWithdrawn ? undefined : attemptId });
      }
      if (known.length && (!stored || JSON.stringify(left) !== JSON.stringify(stored))) await write(left);
      return left.some(({ userId, token, attemptId }) => !token && !attemptId && userId !== keep());
    });
  if (!(await release())) return;
  // outside the turn: it can take long, and a registration mustn't wait for it
  const token = await findToken();
  if (token) await release(token);
};
