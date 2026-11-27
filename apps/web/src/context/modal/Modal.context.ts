import { createContext } from 'react';

import type { IModalContextValue } from './Modal.context.types';

export const ModalContext = createContext<IModalContextValue | undefined>(undefined);
