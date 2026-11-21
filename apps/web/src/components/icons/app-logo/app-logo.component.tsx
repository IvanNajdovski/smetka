import type { IAppLogoProps } from './app-logo.types';

// the Сметка mark: a torn-off receipt with item lines and a teal total.
// Colors come from the theme tokens, so it flips with dark mode; size it
// with a height class (the mark is 3:4). Decorative: pair it with the name.
export const AppLogo = ({ className }: IAppLogoProps) => (
  <svg viewBox="0 0 48 64" aria-hidden className={className} fill="none" strokeLinecap="round">
    <path
      d="M9 9 Q9 6 12 6 H36 Q39 6 39 9 V56 L34 59.2 L29 56 L24 59.2 L19 56 L14 59.2 L9 56 Z"
      className="fill-background stroke-foreground"
      strokeWidth={3}
      strokeLinejoin="round"
    />
    <path d="M15 16H33M15 23H28M15 30H31" className="stroke-foreground" strokeWidth={3} />
    <path d="M15 37.5h18" className="stroke-slate" strokeWidth={1.4} strokeDasharray="1.6 1.6" strokeLinecap="butt" />
    <path d="M15 45H33" className="stroke-teal" strokeWidth={3.6} />
  </svg>
);
