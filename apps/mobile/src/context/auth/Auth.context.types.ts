import type { IAppUser } from '@smetka/shared-types';
import type { ReactNode } from 'react';

export interface IAuthContextValue {
  accessToken?: string;
  setAccessToken: (token: string) => Promise<void>;
  clearAccessToken: () => Promise<void>;
  user?: IAppUser;
  isUserLoading: boolean;
  isAuthenticated: boolean;
  /** true once the token has been read from secure storage (async on mobile) */
  isHydrated: boolean;
}

export interface IAuthProviderProps {
  children: ReactNode;
}
