import type { IAppUser, IAuthTokens } from '@smetka/shared-types';
import type { ReactNode } from 'react';

export interface IAuthContextValue {
  accessToken?: string;
  /** after sign-in or a password change: store the new pair */
  setSession: (tokens: IAuthTokens) => void;
  /** sign out on this device (ends its session on the server too) */
  signOut: () => void;
  user?: IAppUser;
  isUserLoading: boolean;
  isAuthenticated: boolean;
  /** true once the client has reconciled the real localStorage token past
   *  the SSR-consistent first render — see Auth.context.provider.tsx */
  isHydrated: boolean;
}

export interface IAuthProviderProps {
  children: ReactNode;
}
