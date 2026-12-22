import { createContext } from 'react';

import type { IConnectionContextValue } from './Connection.context.types';

export const ConnectionContext = createContext<IConnectionContextValue>({ isOffline: false });
