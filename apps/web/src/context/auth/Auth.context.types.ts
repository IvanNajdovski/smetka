import type { IAppUser } from '@smetka/shared-types';
import type { ReactNode } from 'react';

export interface IAuthContextValue {
  accessToken?: string;
  setAccessToken: (token: string) => void;
  clearAccessToken: () => void;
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
