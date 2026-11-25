import { useId } from 'react';

import { APP_LOGO_PAPER_PATH, APP_LOGO_ROWS } from './app-logo.constants';
import type { IAppLogoProps } from './app-logo.types';

// the Сметка mark: a torn-off receipt with item lines and a teal total.
// Colors come from the theme tokens, so it flips with dark mode; size it
// with a height class (the mark is 3:4). Decorative: pair it with the name.
// `animated`: a scan band sweeps down it once, then again every 30 s, the
// mobile app's receipt-reading loader played once; still under "reduce
// motion" (app-logo-* in globals.css).
export const AppLogo = ({ className, animated = false }: IAppLogoProps) => {
  const clipId = useId();

  return (
    <svg
      viewBox="0 0 48 64"
      aria-hidden
      className={animated ? `app-logo-animated ${className ?? ''}` : className}
      fill="none"
      strokeLinecap="round"
    >
      {animated ? (
        <defs>
          <clipPath id={clipId}>
            <path d={APP_LOGO_PAPER_PATH} />
          </clipPath>
        </defs>
      ) : null}
      <path d={APP_LOGO_PAPER_PATH} className="fill-background stroke-foreground" strokeWidth={3} strokeLinejoin="round" />
      {animated ? (
        <g clipPath={`url(#${clipId})`} className="app-logo-scan">
          <rect x={9} y={2} width={30} height={8} className="fill-teal" fillOpacity={0.18} />
          <rect x={9} y={9.4} width={30} height={1.2} className="fill-teal" />
        </g>
      ) : null}
      {APP_LOGO_ROWS.map((d, index) => (
        <path key={d} d={d} className={`app-logo-line app-logo-line-${index + 1} stroke-foreground`} strokeWidth={3} />
      ))}
      <path
        d="M15 37.5h18"
        className="app-logo-line app-logo-line-4 stroke-slate"
        strokeWidth={1.4}
        strokeDasharray="1.6 1.6"
        strokeLinecap="butt"
      />
      <path d="M15 45H33" className="app-logo-line app-logo-line-5 stroke-teal" strokeWidth={3.6} />
    </svg>
  );
};
