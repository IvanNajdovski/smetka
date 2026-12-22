import type { ReactNode } from 'react';
import type { Edge } from 'react-native-safe-area-context';

export interface IScreenShellProps {
  title?: string;
  /** rendered at the right end of the title row, e.g. a "Log out" link */
  headerRight?: ReactNode;
  /** which safe-area edges to pad; screens under the tab bar skip 'bottom' */
  edges?: Edge[];
  /** what's inside says itself that there's no connection */
  hasOwnNotice?: boolean;
  children: ReactNode;
}
