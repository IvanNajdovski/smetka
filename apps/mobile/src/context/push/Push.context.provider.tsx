import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { useAuth } from '@/context/auth/useAuth.hook';
import { useLocale } from '@/context/locale/useLocale.hook';
import { PUSH_STORAGE_KEY } from '@/utils/constants/storage.constants';
import { PushServices, PushTokenResultEnum } from '@/utils/services/push.services';
import { SessionServices } from '@/utils/services/session.services';
import { StorageServices } from '@/utils/services/storage.services';

import { PushContext } from './Push.context';
import { isPushPending, notePushIntent, PushRegisterResultEnum, registerPush, releasePush } from './Push.context.registrations';
import { PushSettingEnum } from './Push.context.types';
import type { IPushContextValue, IPushProviderProps } from './Push.context.types';

// Push on the phone (docs/tasks/mobile-app.md, step 6): the choice is saved
// on the phone. Turning it on, or signing in with it on, registers the token
// (and the language to write in); a launch or a language change only renews
// that, since the server's answer counts over an old choice on the phone. A tap opens the
// notification's `url` (a product, the list or My products).
export const PushProvider = ({ children }: IPushProviderProps) => {
  const { accessToken, user, isHydrated } = useAuth();
  const { locale } = useLocale();
  const lastResponse = Notifications.useLastNotificationResponse();
  // a token whose profile hasn't loaded says nothing yet about who is signed in
  const isAccountKnown = isHydrated && (!accessToken || !!user);
  const userId = accessToken ? user?.id : undefined;

  const handledResponseRef = useRef<string>(undefined);
  // the latest choice, account and language, for steps that waited meanwhile
  const choice = useRef<PushSettingEnum>(undefined);
  const account = useRef<string>(undefined);
  const language = useRef(locale);
  // for a phone whose app chose before it kept its registrations: who it may be registered for
  const hadChoice = useRef(false);
  const lastAccount = useRef<string>(undefined);
  // who was signed in (no one: undefined) when last known; unset until then
  const seen = useRef<{ userId?: string }>(undefined);
  const session = useRef<number>(undefined);
  const attempt = useRef(0);
  // the choice still to be written on the phone, and the writes so far, in order
  const unwritten = useRef<PushSettingEnum>(undefined);
  const writing = useRef<Promise<unknown>>(Promise.resolve());

  const [setting, setSetting] = useState<PushSettingEnum>();
  const [isLoaded, setIsLoaded] = useState(false);
  const [problem, setProblem] = useState<IPushContextValue['problem']>();
  const [isBusy, setIsBusy] = useState(false);
  const [isNotSaved, setIsNotSaved] = useState(false);

  // an Off that can't be written takes the saved On away, or the next launch
  // would turn notifications on again; one that can't do either is said in Me
  const writeChoice = useCallback(() => {
    writing.current = writing.current.then(async () => {
      const next = unwritten.current;
      if (!next) return;
      const isWritten = await StorageServices.set(PUSH_STORAGE_KEY, next);
      const isSafe = isWritten || (next === PushSettingEnum.Off && (await StorageServices.delete(PUSH_STORAGE_KEY)));
      // chosen again meanwhile: that one's write follows
      if (unwritten.current !== next) return;
      if (isWritten) unwritten.current = undefined;
      setIsNotSaved(!isSafe);
    });
  }, []);

  const save = useCallback(
    (next: PushSettingEnum) => {
      choice.current = next;
      unwritten.current = next;
      setSetting(next);
      writeChoice();
    },
    [writeChoice],
  );

  const release = useCallback(
    () =>
      releasePush({
        keep: () => (choice.current === PushSettingEnum.On ? account.current : undefined),
        signedIn: () => account.current,
        legacy: () => (hadChoice.current ? lastAccount.current : undefined),
        findToken: async () => {
          const result = await PushServices.getToken(false);
          return result.status === PushTokenResultEnum.Ok ? result.token : undefined;
        },
      }),
    [],
  );

  /** the token to the server; asks for permission only when `ask`. Unless
   *  turned on (`isNew`) or signed in just now, one the server no longer has turns the choice Off */
  const register = useCallback(async ({ ask, isNew, isSignIn }: { ask?: boolean; isNew?: boolean; isSignIn?: boolean }): Promise<boolean> => {
    const started = attempt.current;
    const owner = account.current;
    const startedIn = session.current;
    // the live session too: it changes before this provider hears of it
    const isWanted = () =>
      !!owner &&
      account.current === owner &&
      SessionServices.currentSession() === startedIn &&
      choice.current === PushSettingEnum.On;
    if (!owner || !isWanted()) return false;
    if (isSignIn) await notePushIntent(owner, isWanted);
    const result = await PushServices.getToken(!!ask);
    if (!isWanted()) return false;
    if (result.status !== PushTokenResultEnum.Ok) {
      setProblem(result.status);
      return false;
    }
    const input = { token: result.token, locale: language.current };
    const outcome = await registerPush({ userId: owner, input, isWanted, isNew: !!isNew });
    // not when it was switched meanwhile
    if (outcome === PushRegisterResultEnum.Gone && isWanted() && attempt.current === started) {
      save(PushSettingEnum.Off);
      void release();
    }
    if (outcome !== PushRegisterResultEnum.Registered) return false;
    setProblem(undefined);
    return true;
  }, [save, release]);

  const setOn = useCallback(
    async (on: boolean) => {
      const mine = ++attempt.current;
      if (!on) {
        save(PushSettingEnum.Off);
        setProblem(undefined);
        setIsBusy(false);
        // what fails is tried again (below); the switch doesn't wait for it
        void release();
        return;
      }
      const owner = account.current;
      if (!owner) return;
      const previous = choice.current;
      choice.current = PushSettingEnum.On;
      setIsBusy(true);
      const isRegistered = await register({ ask: true, isNew: true }).catch(() => false);
      if (attempt.current !== mine) return;
      setIsBusy(false);
      // signed out meanwhile: no answer about the choice
      if (account.current !== owner) choice.current = previous;
      else save(isRegistered ? PushSettingEnum.On : PushSettingEnum.Off);
      // the server may have done it even when the answer got lost
      if (!isRegistered) void release();
    },
    [register, release, save],
  );

  const askOnce = useCallback(async () => {
    if (isLoaded && setting === undefined && userId) await setOn(true);
  }, [isLoaded, setting, userId, setOn]);

  useEffect(() => {
    void StorageServices.get<PushSettingEnum>(PUSH_STORAGE_KEY).then((saved) => {
      choice.current = saved ?? undefined;
      hadChoice.current = !!saved;
      setSetting(saved ?? undefined);
      setIsLoaded(true);
    });
  }, []);

  // on launch, sign-in, sign-out and a language change: an account that left
  // is taken off this phone, the one here registered when it just signed in, else
  // renewed (quietly, never asking)
  useEffect(() => {
    account.current = userId;
    session.current = SessionServices.currentSession();
    if (userId) lastAccount.current = userId;
    language.current = locale;
    if (!isLoaded || !isAccountKnown) return;
    const isSignIn = !!seen.current && seen.current.userId !== userId;
    seen.current = { userId };
    void release();
    void register({ isSignIn }).catch(() => undefined);
  }, [isLoaded, isAccountKnown, userId, locale, release, register]);

  // what failed or couldn't be asked for yet, again each time the app comes back
  useEffect(() => {
    if (!isLoaded || !isAccountKnown) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      writeChoice();
      void release();
      void (async () => {
        if (userId && (await isPushPending(userId))) await register({});
      })().catch(() => undefined);
    });
    return () => subscription.remove();
  }, [isLoaded, isAccountKnown, userId, release, register, writeChoice]);

  // a tap on a notification (also the one that opened the app)
  useEffect(() => {
    const id = lastResponse?.notification.request.identifier;
    const url = lastResponse?.notification.request.content.data?.url;
    if (!id || id === handledResponseRef.current || typeof url !== 'string' || !url.startsWith('/')) return;
    handledResponseRef.current = id;
    router.push(url as never);
  }, [lastResponse]);

  const value = useMemo<IPushContextValue>(
    () => ({ isOn: setting === PushSettingEnum.On, problem, isBusy, isNotSaved, retrySave: writeChoice, setOn, askOnce }),
    [setting, problem, isBusy, isNotSaved, writeChoice, setOn, askOnce],
  );

  return <PushContext.Provider value={value}>{children}</PushContext.Provider>;
};
