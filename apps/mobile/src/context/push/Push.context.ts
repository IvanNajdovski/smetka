import { createContext } from 'react';

import type { IPushContextValue } from './Push.context.types';

export const PushContext = createContext<IPushContextValue | undefined>(undefined);
