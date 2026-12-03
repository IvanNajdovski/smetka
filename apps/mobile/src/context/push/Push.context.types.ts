import type { ReactNode } from 'react';

import type { PushTokenResultEnum } from '@/utils/services/push.services';

/** the phone's choice, saved under PUSH_STORAGE_KEY; none = never asked */
export enum PushSettingEnum {
  On = 'on',
  Off = 'off',
}

export interface IPushContextValue {
  /** notifications are on for this phone and account (Me's switch) */
  isOn: boolean;
  /** why turning on didn't work: not allowed, refused in the phone's settings, or this build can't push */
  problem?: Exclude<PushTokenResultEnum, PushTokenResultEnum.Ok>;
  isBusy: boolean;
  setOn: (on: boolean) => Promise<void>;
  /** the first follow or bell: asks once; a no is remembered (Me can still turn it on) */
  askOnce: () => Promise<void>;
  /** before sign-out: this account gets no more notifications; the phone keeps its choice */
  forgetAccount: () => Promise<void>;
}

export interface IPushProviderProps {
  children: ReactNode;
}
