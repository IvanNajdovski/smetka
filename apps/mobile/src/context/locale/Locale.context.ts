import { createContext } from 'react';

import type { ILocaleContextValue } from './Locale.context.types';

export const LocaleContext = createContext<ILocaleContextValue | undefined>(undefined);
