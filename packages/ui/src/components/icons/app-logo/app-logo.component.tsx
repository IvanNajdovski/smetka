import { APP_LOGO_PAPER_PATH, APP_LOGO_ROWS } from './app-logo.constants';
import type { IAppLogoProps } from './app-logo.types';

// the Сметка mark: a torn-off receipt with item lines and a teal total.
// Colors come from the theme tokens, so it flips with dark mode; size it
// with a height class (the mark is 3:4). Decorative: pair it with the name.
// `animated`: the receipt prints every 10 s, rows then total drawing in,
// holding, then shrinking back (app-logo-* in theme.css, the same loop as
// the coming-soon page); still under "reduce motion". pathLength={1} lets
// one keyframe set fit every line.
export const AppLogo = ({ className, animated = false }: IAppLogoProps) => (
  <svg
    viewBox="0 0 48 64"
    aria-hidden
    className={animated ? `app-logo-animated ${className ?? ''}` : className}
    fill="none"
    strokeLinecap="round"
  >
    <path d={APP_LOGO_PAPER_PATH} className="fill-background stroke-foreground" strokeWidth={3} strokeLinejoin="round" />
    {APP_LOGO_ROWS.map((d, index) => (
      <path
        key={d}
        d={d}
        pathLength={1}
        className={`app-logo-line app-logo-line-${index + 1} stroke-foreground`}
        strokeWidth={3}
      />
    ))}
    <path d="M15 37.5h18" className="stroke-slate" strokeWidth={1.4} strokeDasharray="1.6 1.6" strokeLinecap="butt" />
    <path d="M15 45H33" pathLength={1} className="app-logo-line app-logo-line-5 stroke-teal" strokeWidth={3.6} />
  </svg>
);
