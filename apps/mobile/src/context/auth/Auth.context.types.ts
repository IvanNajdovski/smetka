import type { IAppUser, IAuthTokens } from '@smetka/shared-types';
import type { ReactNode } from 'react';

export interface IAuthContextValue {
  accessToken?: string;
  /** after sign-in: store the new pair */
  setSession: (tokens: IAuthTokens) => Promise<void>;
  /** sign out on this phone (ends its session on the server too) */
  signOut: () => Promise<void>;
  user?: IAppUser;
  isUserLoading: boolean;
  /** signed in, but the account couldn't be loaded (yet): retryUser asks again */
  isUserFailed: boolean;
  isUserRetrying: boolean;
  retryUser: () => void;
  isAuthenticated: boolean;
  /** true once the token has been read from secure storage (async on mobile) */
  isHydrated: boolean;
}

export interface IAuthProviderProps {
  children: ReactNode;
}
