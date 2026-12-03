import { createContext } from 'react';

import type { IThemeContextValue } from './Theme.context.types';

export const ThemeContext = createContext<IThemeContextValue | undefined>(undefined);
