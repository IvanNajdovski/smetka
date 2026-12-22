import type { ReactNode } from 'react';

export interface IConnectionContextValue {
  /** the last request got no answer */
  isOffline: boolean;
  /** when the API last answered (ms), while offline */
  lastOnlineAt?: number;
}

export interface IConnectionProviderProps {
  children: ReactNode;
}
