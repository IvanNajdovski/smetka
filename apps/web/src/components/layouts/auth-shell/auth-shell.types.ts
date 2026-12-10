import type { ReactNode } from 'react';

export interface IAuthShellProps {
  /** which page: the title and subtitle follow it; only log in and sign up
   *  show the tabs between them and the line under the form */
  mode: 'login' | 'signup' | 'forgot' | 'reset' | 'verify';
  /** the page to go back to after log in or sign up; the tabs carry it */
  returnTo?: string;
  children: ReactNode;
}
