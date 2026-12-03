import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { clearPushToken, setPushToken } from '@/api/services/push/push.service';
import { useAuth } from '@/context/auth/useAuth.hook';
import { useLocale } from '@/context/locale/useLocale.hook';
import { PUSH_STORAGE_KEY } from '@/utils/constants/storage.constants';
import { PushServices, PushTokenResultEnum } from '@/utils/services/push.services';
import { StorageServices } from '@/utils/services/storage.services';

import { PushContext } from './Push.context';
import { PushSettingEnum } from './Push.context.types';
import type { IPushContextValue, IPushProviderProps } from './Push.context.types';

// Push on the phone (docs/tasks/mobile-app.md, step 6): the choice is saved
// on the phone; while it is on and someone is signed in, the token (and the
// language to write in) goes to POST /push/token on every launch, sign-in
// and language change, since a token can change. A tap opens the
// notification's `url` (a product, the list or My products).
export const PushProvider = ({ children }: IPushProviderProps) => {
  const { isAuthenticated } = useAuth();
  const { locale } = useLocale();
  const lastResponse = Notifications.useLastNotificationResponse();

  const handledResponseRef = useRef<string>(undefined);

  const [setting, setSetting] = useState<PushSettingEnum>();
  const [isLoaded, setIsLoaded] = useState(false);
  const [problem, setProblem] = useState<IPushContextValue['problem']>();
  const [isBusy, setIsBusy] = useState(false);

  const save = useCallback((next: PushSettingEnum) => {
    setSetting(next);
    void StorageServices.set(PUSH_STORAGE_KEY, next);
  }, []);

  /** the token to the server; asks for permission only when `ask` */
  const register = useCallback(
    async (ask: boolean): Promise<boolean> => {
      const result = await PushServices.getToken(ask);
      if (result.status !== PushTokenResultEnum.Ok) {
        setProblem(result.status);
        return false;
      }
      await setPushToken({ token: result.token, locale });
      setProblem(undefined);
      return true;
    },
    [locale],
  );

  const setOn = useCallback(
    async (on: boolean) => {
      setIsBusy(true);
      try {
        if (on) {
          save((await register(true)) ? PushSettingEnum.On : PushSettingEnum.Off);
        } else {
          save(PushSettingEnum.Off);
          setProblem(undefined);
          await clearPushToken().catch(() => undefined);
        }
      } catch {
        save(PushSettingEnum.Off);
      } finally {
        setIsBusy(false);
      }
    },
    [register, save],
  );

  const askOnce = useCallback(async () => {
    if (isLoaded && setting === undefined && isAuthenticated) await setOn(true);
  }, [isLoaded, setting, isAuthenticated, setOn]);

  const forgetAccount = useCallback(async () => {
    await clearPushToken().catch(() => undefined);
  }, []);

  useEffect(() => {
    void StorageServices.get<PushSettingEnum>(PUSH_STORAGE_KEY).then((saved) => {
      setSetting(saved ?? undefined);
      setIsLoaded(true);
    });
  }, []);

  // quietly, never asking: on launch, sign-in and a language change
  useEffect(() => {
    // register sets state only after its awaits, never synchronously
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (isAuthenticated && setting === PushSettingEnum.On) void register(false).catch(() => undefined);
  }, [isAuthenticated, setting, register]);

  // a tap on a notification (also the one that opened the app)
  useEffect(() => {
    const id = lastResponse?.notification.request.identifier;
    const url = lastResponse?.notification.request.content.data?.url;
    if (!id || id === handledResponseRef.current || typeof url !== 'string' || !url.startsWith('/')) return;
    handledResponseRef.current = id;
    router.push(url as never);
  }, [lastResponse]);

  const value = useMemo<IPushContextValue>(
    () => ({ isOn: setting === PushSettingEnum.On, problem, isBusy, setOn, askOnce, forgetAccount }),
    [setting, problem, isBusy, setOn, askOnce, forgetAccount],
  );

  return <PushContext.Provider value={value}>{children}</PushContext.Provider>;
};
