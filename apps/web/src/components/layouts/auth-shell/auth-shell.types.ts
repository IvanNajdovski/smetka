import type { ReactNode } from 'react';

export interface IAuthShellProps {
  /** which page: the tabs, title and the line under the form follow it */
  mode: 'login' | 'signup';
  children: ReactNode;
}
