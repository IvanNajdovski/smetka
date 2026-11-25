import { createContext } from 'react';

import type { IAuthContextValue } from './Auth.context.types';

export const AuthContext = createContext<IAuthContextValue | undefined>(undefined);
